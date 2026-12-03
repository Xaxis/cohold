/**
 * This host as a publication witness (DECISIONS D16). For each venture whose charter names this
 * host's witness key, the cron signs a checkpoint that lists every signature published since the
 * last one, chained to it. It signs one at least every HEARTBEAT_BLOCKS even with nothing new, so
 * the witness never looks silent while the host is up. A unique index (migration 0003) keeps two
 * overlapping runs from signing two checkpoints after the same one: that would be public proof the
 * witness equivocated.
 */
import "server-only";
import {
  type CheckpointBody,
  checkSignature,
  parseBody,
  recordId,
  recordText,
  type Signer,
  signRecord,
} from "@cohold/protocol";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";
import { tipHeight } from "../chain";
import { pg } from "../db";
import { env } from "../env";
import { submitAnchor } from "./anchors";

/** A day: well inside the default grace of a week, so a few failed runs never silence the witness. */
export const HEARTBEAT_BLOCKS = 144;

let cachedSigner: Signer | null | undefined;

/** The witness key's signer, or null when WITNESS_KEY is not set (new charters then name none). */
export function witnessSigner(): Signer | null {
  if (cachedSigner !== undefined) return cachedSigner;
  const key = env().WITNESS_KEY;
  if (!key) {
    cachedSigner = null;
    return null;
  }
  const address = addressFromPrivateKey(key, "p2tr");
  cachedSigner = { address, signMessage: async (m) => signMessage(address, m, key) };
  return cachedSigner;
}

export const witnessAddress = (): string | null => witnessSigner()?.address ?? null;

/** Signs the checkpoints that are due. Returns how many it signed and how many ventures it keeps. */
export async function checkpointAll(): Promise<{ ventures: number; signed: number }> {
  const signer = witnessSigner();
  if (!signer) return { ventures: 0, signed: 0 };
  const ventures = await pg()<{ id: string }[]>`
    select id from cohold.records
     where type = 'formation' and published_at is not null and withdrawn_at is null
       and (body::jsonb #>> '{charter,witness,address}') = ${signer.address}`;
  if (ventures.length === 0) return { ventures: 0, signed: 0 };
  const tip = await tipHeight();
  let signed = 0;
  for (const v of ventures) {
    try {
      if (await checkpoint(v.id, signer, tip)) signed += 1;
    } catch (e) {
      // One venture's failure must not stop the others; the next run tries again.
      console.error("checkpoint failed", v.id, e);
    }
  }
  return { ventures: ventures.length, signed };
}

/** Signs the venture's next checkpoint if one is due; false when nothing was due. */
async function checkpoint(venture: string, signer: Signer, tip: number): Promise<boolean> {
  const chain = (
    await pg()<{ id: string; body: string }[]>`
      select id, body from cohold.records
       where venture = ${venture} and type = 'checkpoint' and withdrawn_at is null`
  ).map((r) => ({ id: r.id, body: parseBody(JSON.parse(r.body)) as CheckpointBody }));
  const referenced = new Set(chain.map((c) => c.body.prev));
  const heads = chain.filter((c) => !referenced.has(c.id));
  if (heads.length > 1)
    throw new Error(`the witness chain for ${venture} has ${String(heads.length)} heads`);
  const head = heads[0] ?? null;
  const listed = new Set(chain.flatMap((c) => c.body.seen));

  const sigs = await pg()<{ record_id: string; address: string }[]>`
    select distinct s.record_id, s.address
      from cohold.stamps s join cohold.records r on r.id = s.record_id
     where r.venture = ${venture} and r.type <> 'checkpoint'
       and r.published_at is not null and r.withdrawn_at is null`;
  const seen = sigs
    .map((s) => `${s.record_id}:${s.address}`)
    .filter((k) => !listed.has(k))
    .sort();
  if (seen.length === 0 && head && tip - head.body.height < HEARTBEAT_BLOCKS) return false;

  const body: CheckpointBody = {
    cohold: 1,
    type: "checkpoint",
    venture,
    prev: head?.id ?? null,
    height: tip,
    seen,
  };
  const id = recordId(body);
  const envelope = await signRecord(body, signer, new Date());
  const checked = await checkSignature(body, envelope);
  if (!checked.ok)
    throw new Error(`the witness's own signature does not verify: ${checked.reason}`);

  // The record and its signature land together, or neither does: an unsigned link would end the
  // chain. Another run that got there first trips the unique index, and this one signs nothing.
  const stored = await pg().begin(async (tx) => {
    const r = await tx`
      insert into cohold.records (id, venture, type, body, needs, published_at)
      values (${id}, ${venture}, 'checkpoint', ${recordText(body)}, ${[signer.address]}, now())
      on conflict do nothing`;
    if (r.count === 0) return false;
    await tx`
      insert into cohold.stamps (record_id, address, stamp_id, digest, envelope)
      values (${id}, ${signer.address}, ${envelope.id}, ${checked.sig.digest}, ${tx.json(envelope)})`;
    return true;
  });
  if (!stored) return false;
  try {
    await submitAnchor(checked.sig.digest);
  } catch (e) {
    console.error("anchor submit failed", e); // submitMissing retries it
  }
  return true;
}
