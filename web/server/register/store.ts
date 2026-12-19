/**
 * The register as stored: records exactly as signed, their stamps, and anchor proofs. Reading a
 * venture runs the same fold any verifier runs, over the same bundle anyone can download.
 */
import "server-only";
import {
  type Bundle,
  type BundleRecord,
  canSign,
  checkSignature,
  FoldError,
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
import { take } from "../auth/limits";
import { tipHeight } from "../chain";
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
  if (body.type === "checkpoint")
    throw new RecordError(403, "only a venture's witness writes its checkpoints");
  const id = recordId(body);
  const venture = body.type === "formation" ? id : body.venture;
  const room = await take([
    { name: "records-person-h", who: personId, limit: 60, windowSec: 3600 },
    { name: "records-venture-h", who: venture, limit: 600, windowSec: 3600 },
  ]);
  if (!room.ok) throw new RecordError(429, "too many new records: try again later");
  let state: VentureState | null = null;
  let view: VentureView | undefined;
  if (body.type !== "formation") {
    view = await ventureView(venture);
    if (!view) throw new RecordError(404, "no such venture");
    state = view.now;
    if (isRegister(body) && body.prev !== view.now.head)
      throw new RecordError(409, "the register moved on: reload and try again");
  }
  // A record's height starts its clocks (terms, vesting, vote periods), so it must be now. Ballots
  // carry no height.
  if (body.type !== "ballot") {
    const tip = view?.tip ?? (await tipHeight());
    if (body.height > tip + 1 || body.height < tip - 12)
      throw new RecordError(400, `its height must be the current tip (block ${String(tip)})`);
  }
  let needs: Needs;
  try {
    needs = needsFor(state, body);
  } catch (e) {
    throw new RecordError(400, e instanceof Error ? e.message : "nobody can sign this");
  }
  rehearse(view, id, body, needs);
  const named = needs.all;
  await pg()`
    insert into cohold.records (id, venture, type, body, needs, created_by)
    values (${id}, ${venture}, ${body.type}, ${recordText(body)}, ${named}, ${personId})
    on conflict (id) do nothing`;
  // The same bytes again are the same record. One its maker withdrew stays withdrawn: posting its
  // body anew must not bring back what they took back.
  const record = await getRecord(id);
  if (!record) throw new RecordError(409, "this record was withdrawn: start a new one");
  return { record, needs };
}

/**
 * Refuses a record the fold would reject even once everyone it needs has signed, so nobody can
 * fill a venture's register with entries that can never count. The record is folded as if signed
 * by the first signers it needs, unanchored, on top of what is published now.
 */
function rehearse(view: VentureView | undefined, id: string, body: RecordBody, needs: Needs) {
  const signers = new Set(needs.all);
  for (const g of needs.groups) {
    if (g.of === "anyone") {
      if (signers.size === 0 && body.type === "resolution") signers.add(REHEARSAL_SIGNER);
      continue;
    }
    for (const a of g.of.slice(0, g.k)) signers.add(a);
  }
  const rec: SignedRecord = { id, body, signatures: new Map([...signers].map((a) => [a, null])) };
  if (!view) {
    try {
      fold([rec], { at: body.type === "formation" ? body.height : 0, provisional: true });
    } catch (e) {
      throw new RecordError(400, e instanceof FoldError ? e.message : "not a valid formation");
    }
    return;
  }
  if (body.type === "ballot") {
    const p = view.now.proposals.find((x) => x.id === body.proposal);
    if (!p) throw new RecordError(404, "no such vote in this venture");
    if (p.status !== "open" || view.tip > p.closes)
      throw new RecordError(409, "this vote has closed");
    const problem = ballotProblem(view, body.venture, body.proposal, body.voter);
    if (problem) throw new RecordError(403, `that key cannot vote here: ${problem}`);
    return;
  }
  const s = fold([...view.records.map(toSigned), rec], { at: view.tip, provisional: true });
  const problem = s.issues.find((i) => i.record === id);
  if (problem) throw new RecordError(422, `this would not count: ${problem.reason}`);
}

/**
 * A trial ballot from `voter` on this vote, as the fold would see it: its weight, and a note when
 * it would not count. The fold decides who speaks for which snapshot holder (founder consent, key
 * changes after the snapshot), so the server asks it rather than restating the rule.
 */
export function trialBallot(view: VentureView, venture: string, proposal: string, voter: string) {
  const body: RecordBody = {
    cohold: 1,
    type: "ballot",
    venture,
    proposal,
    voter,
    choice: "abstain",
  };
  const id = recordId(body);
  const trial: SignedRecord = { id, body, signatures: new Map([[voter, null]]) };
  const s = fold([...view.records.map(toSigned), trial], { at: view.tip, provisional: true });
  return s.proposals.find((x) => x.id === proposal)?.ballots.find((x) => x.id === id);
}

/** Why a ballot from `voter` would not count on this vote, in the fold's words, or null. */
export function ballotProblem(
  view: VentureView,
  venture: string,
  proposal: string,
  voter: string,
): string | null {
  const b = trialBallot(view, venture, proposal, voter);
  if (!b) return "no such vote";
  const refused = ["no votes at the snapshot", "this key had moved to a new key"];
  return b.note && refused.some((r) => b.note?.startsWith(r)) ? b.note : null;
}

/** Stands in for "anyone" when rehearsing a resolution: never a real key, never stored. */
const REHEARSAL_SIGNER = `bc1p${"q".repeat(58)}`;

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
  const signed = new Set(record.stamps.map((x) => x.address));
  // A retry of a signature already here adds nothing, but it may finish what the first try didn't:
  // publishing, if that request died after storing the last signature.
  if (signed.has(checked.sig.address)) {
    const published = await publishIfComplete(record.id);
    return { record: (await getRecord(record.id)) ?? record, published };
  }
  // Only a key the record asks for may sign it: anyone else's signature would sit in its public
  // bundle, and in the witness's next checkpoint, as if it meant something.
  const needs = await needsOf(record);
  if (!needs || !canSign(needs, signed, checked.sig.address))
    throw new RecordError(403, "this key isn't one this record asks to sign it");
  const env = envelope as StampEnvelope;
  await pg()`
    insert into cohold.stamps (record_id, address, stamp_id, digest, envelope, person_id)
    values (${record.id}, ${checked.sig.address}, ${env.id}, ${checked.sig.digest}, ${pg().json(env)}, ${personId})
    on conflict do nothing`;
  try {
    await submitAnchor(checked.sig.digest);
  } catch (e) {
    // The cron resubmits it (submitMissing): a stamp without an anchor yet is still a valid signature.
    console.error("anchor submit failed", e);
  }
  const published = await publishIfComplete(record.id);
  const after = await getRecord(record.id);
  return { record: after ?? record, published };
}

/** Who a stored record needs, by the venture's state now; null when nobody can sign it. */
async function needsOf(r: StoredRecord): Promise<Needs | null> {
  if (r.body.type === "formation") return needsFor(null, r.body);
  const view = await ventureView(r.venture);
  if (!view) return null;
  try {
    return needsFor(view.now, r.body);
  } catch {
    return null;
  }
}

/** Publishes a collecting record when its signatures meet what it needs. */
export async function publishIfComplete(id: string): Promise<boolean> {
  const r = await getRecord(id);
  if (!r) return false;
  if (r.published_at) return true;
  const signed = new Set(r.stamps.map((s) => s.address));
  const needs = await needsOf(r);
  if (!needs) return false;
  const m = missing(needs, signed);
  if (m.addresses.length || m.groups.length) return false;
  await pg()`update cohold.records set published_at = now() where id = ${id} and published_at is null`;
  return true;
}

/** Withdraws a record still collecting signatures; false when it was already published. */
export async function withdrawRecord(id: string, personId: string): Promise<boolean> {
  const done = await pg()`update cohold.records set withdrawn_at = now()
    where id = ${id} and created_by = ${personId} and published_at is null`;
  return done.count === 1;
}
