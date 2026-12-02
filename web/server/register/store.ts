/**
 * The register as stored: records exactly as signed, their stamps, and anchor proofs. Reading a
 * venture runs the same fold any verifier runs, over the same bundle anyone can download.
 */
import "server-only";
import {
  type Bundle,
  type BundleRecord,
  checkSignature,
  fold,
  isRegister,
  missing,
  type Needs,
  needsFor,
  type OtsAnchor,
  parseBody,
  type RecordBody,
  recordId,
  recordText,
  type SignedRecord,
  type StampEnvelope,
  stateRootOf,
  type VentureState,
} from "@cohold/protocol";
import type { OtsProof } from "@orangecheck/stamp-ots";
import { tipHeight } from "../chain";
import { randomId } from "../crypto";
import { pg } from "../db";
import { submitAnchor } from "./anchors";

export interface StoredRecord {
  id: string;
  venture: string;
  type: string;
  body: RecordBody;
  text: string;
  needs: string[];
  created_by: string | null;
  created_at: Date;
  published_at: Date | null;
  stamps: { address: string; envelope: StampEnvelope; digest: string; anchor: number | null }[];
}

interface Row {
  id: string;
  venture: string;
  type: string;
  body: string;
  needs: string[];
  created_by: string | null;
  created_at: Date;
  published_at: Date | null;
}

async function withStamps(rows: Row[]): Promise<StoredRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const stamps = await pg()<
    {
      record_id: string;
      address: string;
      envelope: StampEnvelope;
      digest: string;
      height: number | null;
    }[]
  >`
    select s.record_id, s.address, s.envelope, s.digest, a.height
      from cohold.stamps s left join cohold.anchors a on a.digest = s.digest and a.status = 'confirmed'
     where s.record_id = any(${ids}) order by s.created_at`;
  return rows.map((r) => ({
    ...r,
    body: JSON.parse(r.body) as RecordBody,
    text: r.body,
    stamps: stamps
      .filter((s) => s.record_id === r.id)
      .map((s) => ({
        address: s.address,
        envelope: s.envelope,
        digest: s.digest,
        anchor: s.height,
      })),
  }));
}

export async function getRecord(id: string): Promise<StoredRecord | undefined> {
  const rows = await pg()<
    Row[]
  >`select * from cohold.records where id = ${id} and withdrawn_at is null`;
  return (await withStamps(rows))[0];
}

/** Every published record of a venture, oldest first. */
export async function publishedRecords(venture: string): Promise<StoredRecord[]> {
  const rows = await pg()<Row[]>`
    select * from cohold.records
     where venture = ${venture} and published_at is not null and withdrawn_at is null
     order by created_at, id`;
  return withStamps(rows);
}

/** Records still collecting signatures. */
export async function collectingRecords(venture: string): Promise<StoredRecord[]> {
  const rows = await pg()<Row[]>`
    select * from cohold.records
     where venture = ${venture} and published_at is null and withdrawn_at is null
     order by created_at, id`;
  return withStamps(rows);
}

export function toSigned(r: StoredRecord): SignedRecord {
  const sigs = new Map<string, number | null>();
  for (const s of r.stamps) {
    const prev = sigs.get(s.address);
    if (prev === undefined || (s.anchor !== null && (prev === null || s.anchor < prev)))
      sigs.set(s.address, s.anchor);
  }
  return { id: r.id, body: r.body, signatures: sigs };
}

export interface VentureView {
  records: StoredRecord[];
  tip: number;
  /** What the register says now, counting signatures still waiting for their anchor. */
  now: VentureState;
  /** What Bitcoin has confirmed so far. */
  confirmed: VentureState;
  root: string;
}

export async function ventureView(venture: string): Promise<VentureView | undefined> {
  const records = await publishedRecords(venture);
  if (!records.some((r) => r.id === venture)) return undefined;
  const tip = await tipHeight();
  const signed = records.map(toSigned);
  const now = fold(signed, { at: tip, provisional: true });
  const confirmed = fold(signed, { at: tip, provisional: false });
  return { records, tip, now, confirmed, root: stateRootOf(now) };
}

/** Everything a verifier needs, in the protocol's bundle format. */
export async function bundleOf(venture: string): Promise<Bundle | undefined> {
  const records = await publishedRecords(venture);
  if (!records.some((r) => r.id === venture)) return undefined;
  const digests = records.flatMap((r) => r.stamps.map((s) => s.digest));
  const anchors = await pg()<{ digest: string; ots: OtsProof; height: number | null }[]>`
    select digest, ots, height from cohold.anchors where digest = any(${digests})`;
  const out: Record<string, OtsAnchor> = {};
  for (const a of anchors) out[a.digest] = { proof: a.ots.proof, claimed_height: a.height };
  return {
    cohold_bundle: 1,
    venture,
    written_at_height: await tipHeight(),
    records: records.map(
      (r): BundleRecord => ({ body: r.body, stamps: r.stamps.map((s) => s.envelope) }),
    ),
    anchors: out,
  };
}

export class RecordError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Stores a new record to collect signatures on. The body is parsed strictly; a register record
 * must point at the venture's current head, so two people can't queue conflicting entries blind.
 */
export async function createRecord(
  raw: unknown,
  personId: string,
): Promise<{ record: StoredRecord; needs: Needs }> {
  let body: RecordBody;
  try {
    body = parseBody(raw);
  } catch (e) {
    throw new RecordError(400, e instanceof Error ? e.message : "not a valid record");
  }
  const id = recordId(body);
  const venture = body.type === "formation" ? id : body.venture;
  let state: VentureState | null = null;
  if (body.type !== "formation") {
    const view = await ventureView(venture);
    if (!view) throw new RecordError(404, "no such venture");
    state = view.now;
    if (isRegister(body) && body.prev !== view.now.head)
      throw new RecordError(409, "the register moved on: reload and try again");
  }
  let needs: Needs;
  try {
    needs = needsFor(state, body);
  } catch (e) {
    throw new RecordError(400, e instanceof Error ? e.message : "nobody can sign this");
  }
  const named = needs.all;
  await pg()`
    insert into cohold.records (id, venture, type, body, needs, created_by)
    values (${id}, ${venture}, ${body.type}, ${recordText(body)}, ${named}, ${personId})
    on conflict (id) do update set withdrawn_at = null`;
  const record = await getRecord(id);
  if (!record) throw new Error("the record vanished");
  return { record, needs };
}

/**
 * Adds one signature. The stamp must verify against the record's bytes; then its digest goes to
 * the OpenTimestamps calendars. The record is published once everyone it needs has signed.
 */
export async function addStamp(
  recordIdHex: string,
  envelope: unknown,
  personId: string,
): Promise<{ record: StoredRecord; published: boolean }> {
  const record = await getRecord(recordIdHex);
  if (!record) throw new RecordError(404, "no such record");
  const checked = await checkSignature(record.body, envelope as StampEnvelope);
  if (!checked.ok) throw new RecordError(400, `the signature does not verify: ${checked.reason}`);
  const env = envelope as StampEnvelope;
  await pg()`
    insert into cohold.stamps (record_id, address, stamp_id, digest, envelope, person_id)
    values (${record.id}, ${checked.sig.address}, ${env.id}, ${checked.sig.digest}, ${pg().json(env)}, ${personId})
    on conflict do nothing`;
  try {
    await submitAnchor(checked.sig.digest);
  } catch (e) {
    // The cron retries: a stamp without an anchor yet is still a valid signature.
    console.error("anchor submit failed", e);
  }
  const published = await publishIfComplete(record.id);
  const after = await getRecord(record.id);
  return { record: after ?? record, published };
}

/** Publishes a collecting record when its signatures meet what it needs. */
export async function publishIfComplete(id: string): Promise<boolean> {
  const r = await getRecord(id);
  if (!r) return false;
  if (r.published_at) return true;
  const signed = new Set(r.stamps.map((s) => s.address));
  let needs: Needs;
  if (r.body.type === "formation") needs = needsFor(null, r.body);
  else {
    const view = await ventureView(r.venture);
    if (!view) return false;
    try {
      needs = needsFor(view.now, r.body);
    } catch {
      return false;
    }
  }
  const m = missing(needs, signed);
  if (m.addresses.length || m.groups.length) return false;
  await pg()`update cohold.records set published_at = now() where id = ${id} and published_at is null`;
  return true;
}

export async function withdrawRecord(id: string, personId: string): Promise<void> {
  await pg()`update cohold.records set withdrawn_at = now()
    where id = ${id} and created_by = ${personId} and published_at is null`;
}

export const newSlugSuffix = () => randomId(4).toLowerCase();
