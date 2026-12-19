/**
 * The register fold: signed records in, the venture's state at a block height out.
 *
 * Pure and deterministic. The caller verifies signatures and Bitcoin anchors (bundle.ts) and hands
 * in, for each record, the addresses that signed it and the height each signature was anchored at.
 * Everything else, the order of the register, who may sign what, the cap table, vesting, founder
 * seats and tallies, is decided here from the records alone, so any two machines given the same
 * records compute the same state, byte for byte (stateRoot).
 *
 * Time: a signature counts from the block that anchors it. A record is complete when the
 * signatures it needs are all anchored; a register entry takes effect at
 * max(its completion, the entry before it). Founder terms, vesting and deadlines are block heights.
 */
import { canonicalJson } from "./canonical.ts";
import { lotId } from "./records.ts";
import type {
  Action,
  Address,
  BallotBody,
  Charter,
  CheckpointBody,
  DecisionKey,
  DecisionRule,
  Entity,
  FormationBody,
  FounderSeat,
  Height,
  Issuance,
  ProposalBody,
  RecordBody,
  RecordId,
  RegisterBody,
  Registrar,
  Tally,
  UpdateBody,
  Vesting,
} from "./types.ts";
import { type VestedAt, vestedAt } from "./vesting.ts";

export interface SignedRecord {
  id: RecordId;
  body: RecordBody;
  /**
   * Addresses holding a verified signature on this record, each with the height its signature was
   * anchored at (the earliest, if there are several), or null when not anchored (yet).
   */
  signatures: ReadonlyMap<Address, Height | null>;
}

export interface FoldOptions {
  /** The state as of this height: entries that take effect later are left out. */
  at: Height;
  /**
   * The provisional view of "now": an unanchored signature counts from its record's declared
   * height. Without it, unanchored signatures do not count yet and the register stops at the first
   * entry that needs one.
   */
  provisional: boolean;
}

export type EntryStatus = "applied" | "rejected" | "orphaned" | "pending" | "later";

export interface EntryState {
  id: RecordId;
  type: RecordBody["type"];
  /** Height it took effect at; null while it waits for an anchor. */
  effective: Height | null;
  /** True when that height rests on at least one signature not anchored yet. */
  provisional: boolean;
  status: EntryStatus;
  reason: string | null;
  signers: Address[];
}

export interface LotState {
  id: string;
  holder: Address;
  name: string;
  class: string;
  shares: number;
  vesting: Vesting | null;
  issued_by: RecordId;
  issued_at: Height;
  register_ref: string;
  resolved: Record<string, Height>;
  stop: Height | null;
  stop_reason: "lapsed" | "removed" | "removed_for_cause" | "resigned" | null;
  accelerate_bp: number;
  cancel_at_stop: boolean;
  now: VestedAt;
}

export interface SeatState {
  address: Address;
  name: string;
  role: string;
  term: number;
  term_start: Height;
  term_end: Height;
  status: "seated" | "lapsed" | "removed" | "resigned";
  ended_at: Height | null;
  history: { height: Height; event: string; record: RecordId | null }[];
}

export interface HolderState {
  address: Address;
  names: string[];
  by_class: Record<string, { outstanding: number; vested: number; unvested: number }>;
  outstanding: number;
  vested: number;
  votes: number;
  /** Share of all votes, in basis points. */
  votes_bp: number;
}

export interface ClassState {
  id: string;
  name: string;
  authorized: number;
  outstanding: number;
  votes_per_share: number;
}

export interface BallotState {
  id: RecordId;
  voter: Address;
  choice: BallotBody["choice"];
  weight: number;
  anchored: Height | null;
  counted: boolean;
  note: string | null;
}

export interface ProposalState {
  id: RecordId;
  body: ProposalBody;
  proposer: Address[];
  opened: Height;
  closes: Height;
  rule: DecisionRule;
  /** Voting weight per address at the snapshot: the register just before the proposal. */
  weights: Record<Address, number>;
  total: number;
  founders: Address[];
  ballots: BallotState[];
  /** Counted as of the fold height: final once `at` is past `closes` and anchors are in. */
  tally: Tally;
  status: "open" | "closed" | "resolved";
  resolution: RecordId | null;
  /** The recorded result once resolved: true if it passed, false if not; null while unresolved. */
  passed: boolean | null;
  /** Whether its action took effect (a passed vote with no action enacts nothing). */
  enacted: boolean;
  /** For an issue action: the registrar's issue entry that carried it out. */
  issued: RecordId | null;
}

export interface Issue {
  record: RecordId;
  type: string;
  reason: string;
}

export interface VentureState {
  venture: RecordId;
  name: string;
  entity: Entity | null;
  formed: Height;
  at: Height;
  provisional: boolean;
  head: RecordId;
  charter: Charter;
  charters: { version: number; record: RecordId; effective: Height }[];
  classes: ClassState[];
  lots: LotState[];
  holders: HolderState[];
  seats: SeatState[];
  proposals: ProposalState[];
  updates: { id: RecordId; body: UpdateBody; author: Address; anchored: Height | null }[];
  entries: EntryState[];
  issues: Issue[];
  totals: { outstanding: number; votes: number };
  /** The publication witness's chain as this fold counts it, or null when the charter names none. */
  witness: WitnessState | null;
}

export interface WitnessState {
  address: Address;
  grace_blocks: number;
  /** Checkpoints on the witness's chain that count at this height. */
  checkpoints: number;
  /** When the last of them counts from, or null before the first. */
  last: Height | null;
  /** Where the witness stopped counting, having been silent longer than its grace, or null. */
  silent_from: Height | null;
  /** Anchored signatures the witness has not listed yet, which count once it does. */
  waiting: number;
  /**
   * Signatures the counted checkpoints list that are not among the records folded. A witness must
   * publish what it lists: one it keeps hidden would count from its early listing once shown. An
   * honest witness's bundle has none, so any here is a warning worth showing.
   */
  unpublished: number;
}

export class FoldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FoldError";
  }
}

/** Thrown by checks: the entry is invalid for this reason. */
class Reject extends Error {}
const reject = (why: string): never => {
  throw new Reject(why);
};

/** Every address in `all` signs, and for each group, at least `k` of `of` ("anyone": any signer). */
interface Requirement {
  all: Address[];
  groups: { of: Address[] | "anyone"; k: number }[];
}

const INF = Number.POSITIVE_INFINITY;

// ---------------------------------------------------------------------------------------------
// Working state (mutable during the fold, frozen into VentureState at the end)
// ---------------------------------------------------------------------------------------------

interface Work {
  venture: RecordId;
  formation: FormationBody;
  formed: Height;
  charter: Charter;
  charters: { version: number; record: RecordId; effective: Height }[];
  lots: Map<string, LotState>;
  seats: Map<Address, SeatState>;
  proposals: Map<RecordId, ProposalState>;
  /**
   * When each address held a seated founder seat, ends inclusive: who could speak for the venture.
   * `ended` says whether the term ran out ("term") or an entry ended it ("entry").
   */
  /**
   * Which address held a seat over which heights. `ended` says how the span closed: the term ran
   * out, an entry ended the seat (resignation, removal), or the seat moved to the key in `next`.
   */
  spans: {
    address: Address;
    from: Height;
    to: Height | null;
    ended: "term" | "entry" | "moved" | null;
    next?: Address;
  }[];
  /** Key changes in register order: votes and actions about a holder follow them to a new key. */
  rekeys: { from: Address; to: Address; effective: Height; seq: number }[];
  /** How many register entries have been enacted: orders rekeys against proposal snapshots. */
  seq: number;
  /** For each proposal, `seq` when it took its snapshot. */
  snapshotSeq: Map<RecordId, number>;
  /** Effective height reached so far: lapses up to here have been processed. */
  height: Height;
}

/** A copy of the working state that can be advanced without touching the original. */
function cloneWork(w: Work): Work {
  const { formation, ...rest } = w;
  return { ...structuredClone(rest), formation };
}

function openSpan(w: Work, address: Address, from: Height) {
  w.spans.push({ address, from, to: null, ended: null });
}

function closeSpan(
  w: Work,
  address: Address,
  to: Height,
  ended: "term" | "entry" | "moved",
  next?: Address,
) {
  const s = w.spans.find((x) => x.address === address && x.to === null);
  if (s) {
    s.to = to;
    s.ended = ended;
    if (next) s.next = next;
  }
}

function votesPerShare(w: Work, classId: string, h: Height): number {
  const c = w.charter.classes.find((x) => x.id === classId);
  if (!c) return 0;
  if (c.sunset && h >= w.formed + c.sunset.after_blocks) return c.sunset.then_votes_per_share;
  return c.votes_per_share;
}

function lotFacts(l: LotState) {
  return {
    shares: l.shares,
    vesting: l.vesting,
    resolved: new Map(Object.entries(l.resolved)),
    stop: l.stop,
    accelerate_bp: l.accelerate_bp,
    cancel_at_stop: l.cancel_at_stop,
  };
}

function outstandingByClass(w: Work, h: Height): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of w.lots.values()) {
    const v = vestedAt(lotFacts(l), h);
    out.set(l.class, (out.get(l.class) ?? 0) + v.outstanding);
  }
  return out;
}

function weightsAt(w: Work, h: Height): Map<Address, number> {
  const weights = new Map<Address, number>();
  for (const l of w.lots.values()) {
    const v = vestedAt(lotFacts(l), h);
    const counted = w.charter.voting.unvested_votes ? v.outstanding : v.vested;
    const votes = counted * votesPerShare(w, l.class, h);
    if (votes > 0) weights.set(l.holder, (weights.get(l.holder) ?? 0) + votes);
  }
  return weights;
}

/** How many seated founders a founders-kept register needs for a change. */
export function registrarK(threshold: number | "majority", seatedCount: number): number {
  const n = Math.max(1, seatedCount);
  return threshold === "majority" ? Math.floor(n / 2) + 1 : Math.min(threshold, n);
}

/**
 * The address a founder named by `a` holds their seat at now: `a` itself if it holds a seat,
 * otherwise wherever the key changes, taken in register order, carried it. A single pass, so a key
 * that moves away and back resolves correctly and nothing can loop.
 */
function current(w: Work, a: Address): Address {
  if (w.seats.has(a)) return a;
  let x = a;
  for (const r of w.rekeys) if (r.from === x) x = r.to;
  return x;
}

/**
 * The registrar group for a change. A founders registrar is `threshold` (or a majority) of the
 * seated founders. For a rekey of a seated founder it is counted among the other seated founders,
 * so nobody's own key vouches for their own key change; a lone seated founder still signs for
 * themself. With no seated founders the group is empty and cannot be met.
 */
export function registrarGroupFor(
  reg: Registrar,
  seatedNow: readonly Address[],
  rekeyFrom?: Address,
): { of: Address[]; k: number } {
  if (reg.by === "keys") return { of: [...reg.addresses], k: reg.threshold };
  const others =
    rekeyFrom !== undefined && seatedNow.includes(rekeyFrom)
      ? seatedNow.filter((a) => a !== rekeyFrom)
      : [...seatedNow];
  if (others.length === 0 && seatedNow.length > 0) return { of: [...seatedNow], k: 1 };
  return { of: others, k: registrarK(reg.threshold, others.length) };
}

function seated(w: Work): Address[] {
  return [...w.seats.values()].filter((s) => s.status === "seated").map((s) => s.address);
}

function endSeat(
  w: Work,
  s: SeatState,
  h: Height,
  why: "lapsed" | "removed" | "removed_for_cause" | "resigned",
  record: RecordId | null,
) {
  s.status = why === "removed_for_cause" ? "removed" : why;
  s.ended_at = h;
  closeSpan(w, s.address, h, why === "lapsed" ? "term" : "entry");
  s.history.push({ height: h, event: why, record });
  const accel = why === "removed" ? w.charter.founders.accelerate_on_removal_without_cause_bp : 0;
  for (const l of w.lots.values()) {
    if (l.holder !== s.address || !l.vesting || l.stop !== null) continue;
    l.stop = h;
    l.stop_reason = why;
    l.accelerate_bp = accel;
    l.cancel_at_stop = w.charter.founders.on_leave === "cancel_unvested";
  }
}

/** Ends every term that ran out at or before `h`, in order. */
function advance(w: Work, h: Height) {
  if (h <= w.height) return;
  lapseUpTo(w, h);
  w.height = h;
}

/** Ends, in order, every seat whose term ran out by `h`, each at its own term's end. */
function lapseUpTo(w: Work, h: Height) {
  for (;;) {
    let next: SeatState | undefined;
    for (const s of w.seats.values()) {
      if (s.status === "seated" && s.term_end <= h && (!next || s.term_end < next.term_end))
        next = s;
    }
    if (!next) break;
    endSeat(w, next, next.term_end, "lapsed", null);
  }
}

function addLots(w: Work, record: RecordId, issuances: Issuance[], h: Height) {
  issuances.forEach((iss, i) => {
    const id = lotId(record, i);
    w.lots.set(id, {
      id,
      holder: iss.holder,
      name: iss.name,
      class: iss.class,
      shares: iss.shares,
      vesting: iss.vesting,
      issued_by: record,
      issued_at: h,
      register_ref: iss.register_ref,
      resolved: {},
      stop: null,
      stop_reason: null,
      accelerate_bp: 0,
      cancel_at_stop: false,
      now: { outstanding: iss.shares, vested: 0, unvested: 0, cancelled: 0, forfeited: 0 },
    });
  });
}

function checkIssuances(w: Work, charter: Charter, issuances: Issuance[], h: Height) {
  const outstanding = outstandingByClass(w, h);
  for (const [i, iss] of issuances.entries()) {
    const c = charter.classes.find((x) => x.id === iss.class);
    if (!c) reject(`issuance ${String(i)}: there is no share class "${iss.class}"`);
    outstanding.set(iss.class, (outstanding.get(iss.class) ?? 0) + iss.shares);
  }
  for (const c of charter.classes) {
    const n = outstanding.get(c.id) ?? 0;
    if (n > c.authorized) {
      reject(
        `class "${c.id}" would have ${String(n)} shares outstanding, more than the ${String(c.authorized)} authorized`,
      );
    }
  }
}

/**
 * A founder renewed after their term ran out gets back the unvested shares the lapse cancelled.
 * That must still fit within each class's authorized count, which may have been used since.
 */
function checkRestore(w: Work, seat: SeatState, h: Height) {
  const outstanding = outstandingByClass(w, h);
  const grew = new Set<string>();
  for (const l of w.lots.values()) {
    if (l.holder !== seat.address || l.stop !== seat.term_end || l.stop_reason !== "lapsed")
      continue;
    const before = vestedAt(lotFacts(l), h).outstanding;
    const after = vestedAt({ ...lotFacts(l), stop: null, cancel_at_stop: false }, h).outstanding;
    if (after <= before) continue;
    outstanding.set(l.class, (outstanding.get(l.class) ?? 0) + after - before);
    grew.add(l.class);
  }
  // A class an amendment dropped can't take shares back: the charter no longer has it (CHARTER §3).
  for (const id of grew) {
    if (!w.charter.classes.some((c) => c.id === id))
      reject(
        `restoring the founder's cancelled shares would put them back in class "${id}", which the charter no longer has`,
      );
  }
  for (const c of w.charter.classes) {
    const n = outstanding.get(c.id) ?? 0;
    if (grew.has(c.id) && n > c.authorized) {
      reject(
        `restoring the founder's cancelled shares, class "${c.id}" would have ${String(n)} shares outstanding, more than the ${String(c.authorized)} authorized`,
      );
    }
  }
}

function newSeat(f: FounderSeat, start: Height, termBlocks: number, record: RecordId): SeatState {
  return {
    address: f.address,
    name: f.name,
    role: f.role,
    term: 1,
    term_start: start,
    term_end: start + termBlocks,
    status: "seated",
    ended_at: null,
    history: [{ height: start, event: "seated", record }],
  };
}

// ---------------------------------------------------------------------------------------------
// Tallies
// ---------------------------------------------------------------------------------------------

/**
 * The count for one proposal over the given ballots (one per voter, already chosen).
 * "deadline": the threshold is over yes + no, the quorum over everything cast.
 * "consent": the threshold is over all voting weight, so the result can no longer change.
 */
export function count(
  rule: DecisionRule,
  weights: Readonly<Record<Address, number>>,
  total: number,
  founders: readonly Address[],
  ballots: readonly { voter: Address; choice: BallotBody["choice"] }[],
  basis: "deadline" | "consent",
): Tally {
  let yes = 0;
  let no = 0;
  let abstain = 0;
  const yesVoters = new Set<Address>();
  for (const b of ballots) {
    const wgt = weights[b.voter] ?? 0;
    if (b.choice === "yes") {
      yes += wgt;
      yesVoters.add(b.voter);
    } else if (b.choice === "no") no += wgt;
    else abstain += wgt;
  }
  const foundersAllYes = founders.length > 0 && founders.every((f) => yesVoters.has(f));
  let passed: boolean;
  if (rule.by === "founders") {
    passed = foundersAllYes;
  } else {
    const B = (n: number) => BigInt(n);
    const founderOk = !rule.founder_consent || foundersAllYes;
    if (basis === "consent") {
      passed =
        yes > 0 &&
        B(yes) * 10_000n > B(rule.threshold_bp) * B(total) &&
        B(yes) * 10_000n >= B(rule.quorum_bp) * B(total) &&
        founderOk;
    } else {
      passed =
        yes > 0 &&
        B(yes) * 10_000n > B(rule.threshold_bp) * B(yes + no) &&
        B(yes + no + abstain) * 10_000n >= B(rule.quorum_bp) * B(total) &&
        founderOk;
    }
  }
  return { yes, no, abstain, total, passed };
}

const DECISION_FOR_ACTION: Record<Action["type"], readonly DecisionKey[]> = {
  amend: ["amend"],
  issue: ["issue"],
  remove_founder: ["founder_remove", "founder_remove_cause"],
  appoint_founder: ["founder_appoint"],
  renew_founder: ["founder_renew"],
  milestone: ["milestone"],
  spend: ["spend"],
};

// ---------------------------------------------------------------------------------------------
// The fold
// ---------------------------------------------------------------------------------------------

/**
 * Copies of one record (same id, so the same body) become one, with the union of their signatures:
 * the earliest anchor per address. The result is in id order, signers in address order, so nothing
 * downstream depends on the order records arrived in.
 */
function mergeRecords(records: readonly SignedRecord[]): SignedRecord[] {
  const byId = new Map<RecordId, { body: RecordBody; sigs: Map<Address, Height | null> }>();
  for (const r of records) {
    const m = byId.get(r.id) ?? { body: r.body, sigs: new Map<Address, Height | null>() };
    for (const [a, h] of r.signatures) {
      const prev = m.sigs.get(a);
      if (prev === undefined || prev === null || (h !== null && h < prev)) m.sigs.set(a, h);
    }
    byId.set(r.id, m);
  }
  return [...byId]
    .sort(([x], [y]) => (x < y ? -1 : 1))
    .map(([id, m]) => ({
      id,
      body: m.body,
      signatures: new Map([...m.sigs].sort(([x], [y]) => (x < y ? -1 : 1))),
    }));
}

const article = (word: string) => (/^[aeiou]/.test(word) ? `an ${word}` : `a ${word}`);

/** A ballot picked to speak for a holder: when it counts from, and whether that waits on an anchor. */
interface Pick {
  r: SignedRecord;
  time: number;
  pending: boolean;
}

/**
 * DECISIONS D16: when each signature counts under the charter's publication witness. The witness's
 * checkpoints form one chain per venture, from its first (prev null). A signature listed on the
 * chain counts from the later of its anchor and that checkpoint; one never listed waits for it.
 * Two checkpoints after the same one are proof the witness equivocated: the earliest counts and the
 * others are listed as issues. A witness silent for longer than its grace (counted from formation
 * until its first checkpoint) stops counting where its grace ran out, and its later checkpoints do
 * not count: signatures it never listed then count from their anchors, but never from before then.
 * A gap between two checkpoints is a fact in any fold. The silence since the last one depends on
 * how far ahead a fold looks, so only a confirmed fold judges it; a provisional fold counts
 * signatures not listed yet as pending.
 *
 * Returns the records other than checkpoints, with their signatures' times adjusted.
 */
function witnessing(
  records: readonly SignedRecord[],
  venture: RecordId,
  formation: FormationBody,
  at: Height,
  provisional: boolean,
  issues: Issue[],
): { records: SignedRecord[]; witness: WitnessState | null } {
  const cw = formation.charter.witness;
  const rest = records.filter((r) => r.body.type !== "checkpoint");
  const checkpoints = records.filter((r) => r.body.type === "checkpoint");
  if (!cw) {
    for (const r of checkpoints)
      issues.push({ record: r.id, type: "checkpoint", reason: "this venture names no witness" });
    return { records: rest, witness: null };
  }
  // Each checkpoint's own time: its anchor, or in a provisional fold before it has one, the height
  // it declares. A checkpoint names its predecessor by id, so a later checkpoint's anchor also
  // proves every earlier one on its chain existed by then: a checkpoint counts from the earliest
  // time among itself and its descendants. One proof that never completes delays its listings
  // until the next checkpoint is anchored, and never ends the chain.
  const byPrev = new Map<string, SignedRecord[]>();
  const own = new Map<RecordId, number>();
  for (const r of checkpoints) {
    const b = r.body as CheckpointBody;
    const why =
      b.venture !== venture
        ? "belongs to another venture"
        : !r.signatures.has(cw.address)
          ? "not signed by the venture's witness"
          : null;
    if (why) {
      issues.push({ record: r.id, type: "checkpoint", reason: why });
      continue;
    }
    const anchor = r.signatures.get(cw.address) ?? null;
    own.set(
      r.id,
      anchor !== null && anchor <= at ? anchor : provisional && anchor === null ? b.height : INF,
    );
    const key = b.prev ?? "";
    byPrev.set(key, [...(byPrev.get(key) ?? []), r]);
  }
  // Earliest time over each checkpoint's descendants, children before parents (no recursion: a
  // chain can be thousands of checkpoints long).
  const time = new Map<RecordId, number>();
  const order: RecordId[] = [];
  const stack: RecordId[] = (byPrev.get("") ?? []).map((r) => r.id);
  const visited = new Set<RecordId>();
  while (stack.length) {
    const id = stack.pop() as RecordId;
    if (visited.has(id)) continue;
    visited.add(id);
    order.push(id);
    for (const c of byPrev.get(id) ?? []) stack.push(c.id);
  }
  for (const id of order.reverse()) {
    let t = own.get(id) ?? INF;
    for (const c of byPrev.get(id) ?? []) t = Math.min(t, time.get(c.id) ?? INF);
    time.set(id, t);
  }

  const seenAt = new Map<string, Height>();
  let cur = "";
  let last = formation.height;
  let count = 0;
  let silent: Height | null = null;
  for (;;) {
    const next = (byPrev.get(cur) ?? [])
      .map((r) => ({ r, t: time.get(r.id) ?? INF }))
      .sort((x, y) => x.t - y.t || (x.r.id < y.r.id ? -1 : x.r.id > y.r.id ? 1 : 0));
    const c = next[0];
    if (!c || c.t > at) break;
    const t = Math.max(c.t, last);
    if (t - last > cw.grace_blocks) {
      silent = last + cw.grace_blocks;
      break;
    }
    for (const o of next.slice(1)) {
      issues.push({
        record: o.r.id,
        type: "checkpoint",
        reason:
          "the witness signed another checkpoint after the same one, which proves it equivocated; the earliest counts",
      });
    }
    for (const x of (c.r.body as CheckpointBody).seen) if (!seenAt.has(x)) seenAt.set(x, t);
    last = t;
    count++;
    cur = c.r.id;
  }
  if (!provisional && silent === null && at - last > cw.grace_blocks)
    silent = last + cw.grace_blocks;

  let waiting = 0;
  const adjusted = rest.map((r): SignedRecord => {
    const sigs = new Map<Address, Height | null>();
    for (const [a, h] of r.signatures) {
      const t = seenAt.get(`${r.id}:${a}`);
      if (h === null) sigs.set(a, null);
      else if (t !== undefined) sigs.set(a, Math.max(h, t));
      else if (silent !== null) sigs.set(a, Math.max(h, silent));
      else if (h > at) sigs.set(a, h);
      else {
        sigs.set(a, null);
        waiting++;
      }
    }
    return { id: r.id, body: r.body, signatures: sigs };
  });
  const present = new Set(rest.flatMap((r) => [...r.signatures.keys()].map((a) => `${r.id}:${a}`)));
  return {
    records: adjusted,
    witness: {
      address: cw.address,
      grace_blocks: cw.grace_blocks,
      checkpoints: count,
      last: count > 0 ? last : null,
      silent_from: silent,
      waiting,
      unpublished: [...seenAt.keys()].filter((k) => !present.has(k)).length,
    },
  };
}

export function fold(input: readonly SignedRecord[], opts: FoldOptions): VentureState {
  const { at, provisional } = opts;
  const merged = mergeRecords(input);
  const formations = merged.filter((r) => r.body.type === "formation");
  if (formations.length !== 1)
    throw new FoldError(
      `expected exactly one formation record, found ${String(formations.length)}`,
    );
  const fr0 = formations[0] as SignedRecord;
  const issues: Issue[] = [];
  const { records, witness } = witnessing(
    merged,
    fr0.id,
    fr0.body as FormationBody,
    at,
    provisional,
    issues,
  );
  const byId = new Map(records.map((r) => [r.id, r]));

  /**
   * When a signature counts. Anchored: its block. Not anchored yet: never in a confirmed fold; in a
   * provisional one, the height its record declares, so looking further ahead never moves it.
   */
  const timeOf = (r: SignedRecord, h: Height | null | undefined): number =>
    h === undefined
      ? INF
      : h === null
        ? provisional && "height" in r.body
          ? r.body.height
          : INF
        : h;

  const signersIn = (r: SignedRecord, g: Requirement["groups"][number]) =>
    [...r.signatures].filter(([a]) => g.of === "anyone" || g.of.includes(a));

  /** Height a record became complete under a requirement, or INF; undefined if a signer is missing. */
  function completion(r: SignedRecord, req: Requirement): number | undefined {
    let h = Number.NEGATIVE_INFINITY;
    for (const a of req.all) {
      if (!r.signatures.has(a)) return undefined;
      h = Math.max(h, timeOf(r, r.signatures.get(a)));
    }
    for (const g of req.groups) {
      const times = signersIn(r, g)
        .map(([, x]) => timeOf(r, x))
        .sort((x, y) => x - y);
      if (times.length < g.k) return undefined;
      // The group is satisfied when its k-th signature is anchored.
      h = Math.max(h, times[g.k - 1] as number);
    }
    return h === Number.NEGATIVE_INFINITY ? timeOf(r, null) : h;
  }

  /** Whether the signatures that completed `req` include one not anchored yet. */
  function reliesOnUnanchored(r: SignedRecord, req: Requirement): boolean {
    if (req.all.some((a) => r.signatures.get(a) === null)) return true;
    return req.groups.some((g) =>
      signersIn(r, g)
        .map(([, x]) => ({ time: timeOf(r, x), pending: x === null }))
        .sort((p, q) => p.time - q.time || Number(p.pending) - Number(q.pending))
        .slice(0, g.k)
        .some((x) => x.pending),
    );
  }

  // --- formation ---
  const fr = byId.get(fr0.id) as SignedRecord;
  const formation = fr.body as FormationBody;
  const venture = fr.id;
  const entries: EntryState[] = [];

  const recipients = (iss: Issuance[]) => [...new Set(iss.map((i) => i.holder))];
  const formReq: Requirement = {
    all: [
      ...new Set([...formation.founders.map((f) => f.address), ...recipients(formation.issuances)]),
    ],
    groups: [],
  };
  const formDone = completion(fr, formReq);
  if (formDone === undefined) {
    const missing = formReq.all.filter((a) => !fr.signatures.has(a));
    throw new FoldError(`the formation record is not signed by ${missing.join(", ")}`);
  }
  if (formDone !== INF && formDone < formation.height) {
    throw new FoldError("the formation record claims a height after the block that anchors it");
  }

  let w: Work = {
    venture,
    formation,
    formed: formation.height,
    charter: formation.charter,
    charters: [],
    lots: new Map(),
    seats: new Map(),
    proposals: new Map(),
    spans: [],
    rekeys: [],
    seq: 0,
    snapshotSeq: new Map(),
    height: formation.height,
  };

  const formEffective = Math.max(formDone, formation.height);
  const state0 = (): VentureState =>
    freeze(w, [], at, provisional, venture, entries, issues, formation);

  if (formEffective > at) {
    // Not formed yet at this height (or still waiting for its anchors).
    entries.push({
      id: venture,
      type: "formation",
      effective: formEffective === INF ? null : formEffective,
      provisional: false,
      status: formEffective === INF ? "pending" : "later",
      reason: null,
      signers: [...fr.signatures.keys()],
    });
    return { ...state0(), head: venture, witness };
  }

  try {
    checkIssuances(w, formation.charter, formation.issuances, formation.height);
    for (const [i, iss] of formation.issuances.entries()) {
      if (
        iss.vesting &&
        iss.vesting.start > formation.height + formation.charter.founders.term_blocks * 10
      ) {
        reject(`issuance ${String(i)}: vesting starts implausibly far in the future`);
      }
    }
  } catch (e) {
    if (e instanceof Reject) throw new FoldError(`the formation record is invalid: ${e.message}`);
    throw e;
  }
  for (const f of formation.founders) {
    w.seats.set(
      f.address,
      newSeat(f, formation.height, formation.charter.founders.term_blocks, venture),
    );
    openSpan(w, f.address, formation.height);
  }
  addLots(w, venture, formation.issuances, formation.height);
  w.charters.push({
    version: formation.charter.version,
    record: venture,
    effective: formEffective,
  });
  entries.push({
    id: venture,
    type: "formation",
    effective: formEffective,
    provisional: reliesOnUnanchored(fr, formReq),
    status: "applied",
    reason: null,
    signers: [...fr.signatures.keys()],
  });

  // --- index the rest, in id order ---
  const byPrev = new Map<RecordId, SignedRecord[]>();
  const ballotsByProposal = new Map<RecordId, SignedRecord[]>();
  const updates: VentureState["updates"] = [];
  for (const r of records) {
    const b = r.body;
    // Checkpoints were taken out by witnessing().
    if (b.type === "formation" || b.type === "checkpoint") continue;
    if (b.venture !== venture) {
      issues.push({ record: r.id, type: b.type, reason: "belongs to another venture" });
      continue;
    }
    if (b.type === "ballot") {
      const list = ballotsByProposal.get(b.proposal) ?? [];
      list.push(r);
      ballotsByProposal.set(b.proposal, list);
    } else if (b.type === "update") {
      // Kept if a founder signed it; checked against seats below, after the register is built.
      updates.push({ id: r.id, body: b, author: "", anchored: null });
    } else {
      const list = byPrev.get(b.prev) ?? [];
      list.push(r);
      byPrev.set(b.prev, list);
    }
  }

  // --- ballots for a proposal: one per holder at the snapshot, following key changes ---
  function ballotsFor(
    w: Work,
    p: ProposalState,
  ): { chosen: Map<Address, Pick>; all: BallotState[]; picks: Map<RecordId, Pick> } {
    // Key changes after the snapshot: the holder a snapshot address stood for votes with the key
    // they hold when their ballot is anchored.
    const since = w.snapshotSeq.get(p.id) ?? 0;
    const moves = w.rekeys.filter((m) => m.seq > since);
    const keyAt = (holder: Address, t: number) => {
      let x = holder;
      for (const m of moves) if (m.effective <= t && m.from === x) x = m.to;
      return x;
    };
    // A founder's consent counts even with no votes: they give it as a founder, not as an owner.
    const consent = p.rule.by === "founders" || p.rule.founder_consent;
    const holders = [...new Set([...Object.keys(p.weights), ...p.founders])].sort();
    const eligible = (h: Address) => (p.weights[h] ?? 0) > 0 || (consent && p.founders.includes(h));
    const chosen = new Map<Address, Pick>();
    const picks = new Map<RecordId, Pick>();
    const speaksFor = new Map<RecordId, Address[]>();
    const all: BallotState[] = [];
    for (const r of ballotsByProposal.get(p.id) ?? []) {
      const b = r.body as BallotBody;
      const signed = r.signatures.has(b.voter);
      const sig = signed ? (r.signatures.get(b.voter) ?? null) : null;
      // Anchored after this height: as far as a fold at `at` knows, not anchored at all.
      const anchored = sig !== null && sig <= at ? sig : null;
      const pending = anchored === null;
      // A ballot declares no height: before its anchor (or before an anchor this fold can't see
      // yet, REGISTER §10.2), a provisional fold counts it from the block its proposal took
      // effect, the earliest it could have been cast.
      const time = anchored ?? (provisional ? p.opened : INF);
      const st: BallotState = {
        id: r.id,
        voter: b.voter,
        choice: b.choice,
        weight: 0,
        anchored,
        counted: false,
        note: null,
      };
      all.push(st);
      if (!signed) {
        st.note = "not signed by the voter";
        continue;
      }
      const forWhom = holders.filter((h) => eligible(h) && keyAt(h, time) === b.voter);
      st.weight = forWhom.reduce((n, h) => n + (p.weights[h] ?? 0), 0);
      if (forWhom.length === 0) {
        st.note =
          holders.includes(b.voter) && keyAt(b.voter, time) !== b.voter
            ? "this key had moved to a new key when the ballot was anchored"
            : "no votes at the snapshot";
        continue;
      }
      const pick: Pick = { r, time, pending };
      picks.set(r.id, pick);
      speaksFor.set(r.id, forWhom);
      for (const h of forWhom) {
        const prev = chosen.get(h);
        // An anchored ballot comes before one still waiting, then the earlier, then the lower id.
        const better =
          !prev ||
          (prev.pending !== pending
            ? !pending
            : time !== prev.time
              ? time < prev.time
              : r.id < prev.r.id);
        if (better) chosen.set(h, pick);
      }
    }
    for (const st of all) {
      const mine = speaksFor.get(st.id);
      if (!mine || st.note !== null) continue;
      if (mine.some((h) => chosen.get(h)?.r.id === st.id)) continue;
      const own = picks.get(st.id) as Pick;
      const other = chosen.get(mine[0] as Address) as Pick;
      st.note =
        !own.pending && !other.pending && own.time === other.time
          ? "anchored in the same block as this voter's other ballot, which counts (the lower record id wins)"
          : "this voter's earlier ballot counts";
    }
    return { chosen, all, picks };
  }

  function onTime(w: Work, p: ProposalState) {
    const { chosen, all, picks } = ballotsFor(w, p);
    const counted: { voter: Address; choice: BallotBody["choice"]; id: RecordId }[] = [];
    for (const [holder, c] of [...chosen].sort(([x], [y]) => (x < y ? -1 : 1))) {
      if (c.time <= p.closes)
        counted.push({ voter: holder, choice: (c.r.body as BallotBody).choice, id: c.r.id });
    }
    const countedIds = new Set(counted.map((c) => c.id));
    const chosenIds = new Set([...chosen.values()].map((c) => c.r.id));
    for (const st of all) {
      if (countedIds.has(st.id)) st.counted = true;
      else if (chosenIds.has(st.id) && st.note === null)
        st.note =
          (picks.get(st.id) as Pick).time === INF
            ? "waiting for its Bitcoin anchor"
            : "anchored after the vote closed";
    }
    return { counted, all, chosen };
  }

  // --- validation of one register entry against the state at its head ---
  function requirementFor(w: Work, r: SignedRecord, b: RegisterBody, h: Height): Requirement {
    switch (b.type) {
      case "issue": {
        // The registrar records every change of ownership; founders authorize unless a vote did.
        const founders = b.authority === "founders" ? seated(w) : [];
        return {
          all: [...new Set([...founders, ...recipients(b.issuances)])],
          groups: [registrarGroupFor(w.charter.registrar, seated(w))],
        };
      }
      case "proposal": {
        const holders = [...weightsAt(w, h).keys()];
        return { all: [], groups: [{ of: [...new Set([...holders, ...seated(w)])], k: 1 }] };
      }
      case "resolution":
        return { all: [], groups: [{ of: "anyone", k: 1 }] };
      case "milestone": {
        const lot = w.lots.get(b.lot);
        const m = lot?.vesting?.milestones.find((x) => x.id === b.milestone);
        if (!m) return reject("no such lot or milestone");
        if (m.resolver.by !== "signature")
          return reject("this milestone is resolved by a vote, not a signature");
        return { all: [m.resolver.address], groups: [] };
      }
      case "rekey":
        return {
          all: [b.from, b.to],
          groups: [registrarGroupFor(w.charter.registrar, seated(w), b.from)],
        };
      case "resign":
        return { all: [b.address], groups: [] };
      default:
        void r;
        return reject("unknown register entry");
    }
  }

  /**
   * Whether an action can be carried out at `e`: checked when its proposal enters the register,
   * and again when a resolution enacts it, against the state then.
   */
  function checkAction(w: Work, a: Action, proposal: ProposalBody, e: Height, enacting: boolean) {
    const c = w.charter;
    switch (a.type) {
      case "amend": {
        if (canonicalJson(a.charter.witness) !== canonicalJson(c.witness))
          reject("the witness is fixed for the venture's life and cannot be amended");
        if (a.charter.version !== c.version + 1)
          reject(
            enacting
              ? "the charter changed since the proposal; this amendment is stale"
              : `the amended charter must be version ${String(c.version + 1)}`,
          );
        for (const [id, n] of outstandingByClass(w, e)) {
          const nc = a.charter.classes.find((x) => x.id === id);
          if (n > 0 && !nc)
            reject(`class "${id}" still has shares outstanding, so it cannot be removed`);
          if (nc && nc.authorized < n)
            reject(`class "${id}" would authorize fewer shares than are outstanding`);
        }
        return;
      }
      case "issue":
        checkIssuances(w, c, a.issuances, e);
        return;
      case "remove_founder":
        if (w.seats.get(current(w, a.address))?.status !== "seated")
          reject(enacting ? "that founder no longer holds a seat" : "that address holds no seat");
        return;
      case "appoint_founder":
        if (w.seats.get(a.founder.address)?.status === "seated")
          reject("that address already holds a seat");
        return;
      case "renew_founder": {
        const s = w.seats.get(current(w, a.address));
        if (!s)
          reject(
            enacting ? "that founder no longer holds a seat" : "that address has never held a seat",
          );
        const seat = s as SeatState;
        const lapsedThisTerm = seat.status === "lapsed" && seat.ended_at === seat.term_end;
        if (seat.status !== "seated" && !lapsedThisTerm)
          reject("only a seated founder, or one whose term just ran out, can be renewed");
        if (a.term !== seat.term + 1) reject(`the next term is term ${String(seat.term + 1)}`);
        if (!enacting && proposal.height < seat.term_end - c.founders.renewal_window_blocks)
          reject("the renewal window has not opened yet");
        if (enacting && lapsedThisTerm) checkRestore(w, seat, e);
        return;
      }
      case "milestone": {
        const lot = w.lots.get(a.lot);
        const m = lot?.vesting?.milestones.find((x) => x.id === a.milestone);
        if (!lot || !m) return reject("no such lot or milestone");
        if (m.resolver.by !== "vote")
          reject("this milestone is resolved by its counterparty's signature");
        if (a.milestone in lot.resolved) reject("that milestone is already resolved");
        if (m.deadline !== null && e > m.deadline) reject("the milestone's deadline has passed");
        return;
      }
      case "spend":
        // An authorization on the record; the money moves under the treasury rules.
        return;
    }
  }

  function validate(w: Work, _r: SignedRecord, b: RegisterBody, e: Height): void {
    const c = w.charter;
    switch (b.type) {
      case "issue": {
        if (b.authority === "founders") {
          if (c.decisions.issue.by !== "founders")
            reject("this charter needs a holder vote to issue shares");
        } else {
          const p = [...w.proposals.values()].find((x) => x.resolution === b.authority);
          if (!p?.enacted || p.body.action?.type !== "issue")
            reject("its authority is not a passed resolution to issue shares");
          const prop = p as ProposalState;
          if (prop.issued) reject("the shares that resolution authorized are already issued");
          const want = canonicalJson((prop.body.action as { issuances: Issuance[] }).issuances);
          if (canonicalJson(b.issuances) !== want)
            reject("it does not issue exactly what the resolution authorized");
        }
        checkIssuances(w, c, b.issuances, e);
        return;
      }
      case "proposal": {
        if (b.action) {
          if (!DECISION_FOR_ACTION[b.action.type].includes(b.decision))
            reject(`${article(b.action.type)} action cannot be decided as ${b.decision}`);
        } else if (
          [
            "amend",
            "issue",
            "founder_remove",
            "founder_remove_cause",
            "founder_appoint",
            "founder_renew",
            "milestone",
          ].includes(b.decision)
        ) {
          reject(`${article(b.decision)} proposal needs an action`);
        }
        if (b.closes < b.height + c.voting.min_period_blocks) {
          reject(`the vote must stay open at least ${String(c.voting.min_period_blocks)} blocks`);
        }
        if (e >= b.closes) reject("the proposal took effect after its own vote closed");
        if (b.action) checkAction(w, b.action, b, e, false);
        return;
      }
      case "resolution": {
        const p = w.proposals.get(b.proposal);
        if (!p) reject("no such proposal in the register before this entry");
        const prop = p as ProposalState;
        if (prop.status === "resolved") reject("that proposal is already resolved");
        const listed = new Set(b.ballots);
        let use: { voter: Address; choice: BallotBody["choice"] }[];
        if (b.basis === "deadline") {
          if (e <= prop.closes) reject("a deadline resolution must come after the vote closes");
          const { counted } = onTime(w, prop);
          const expect = [...new Set(counted.map((x) => x.id))].sort();
          const missing = expect.filter((id) => !listed.has(id));
          const extra = b.ballots.filter((id) => !expect.includes(id));
          if (missing.length)
            reject(
              `it leaves out ${String(missing.length)} valid ballot(s), e.g. ${missing[0] as string}`,
            );
          if (extra.length)
            reject(
              `it counts ${String(extra.length)} ballot(s) that do not count, e.g. ${extra[0] as string}`,
            );
          use = counted;
        } else {
          const { chosen } = ballotsFor(w, prop);
          use = [];
          for (const id of b.ballots) {
            const holders = [...chosen].filter(([, c]) => c.r.id === id);
            if (holders.length === 0) reject(`ballot ${id} is not its voter's counting ballot`);
            const time = (holders[0] as [Address, Pick])[1].time;
            if (time > prop.closes) reject(`ballot ${id} was anchored after the vote closed`);
            if (time > e) reject(`ballot ${id} was anchored after this resolution`);
            for (const [holder, c] of holders)
              use.push({ voter: holder, choice: (c.r.body as BallotBody).choice });
          }
        }
        const t = count(prop.rule, prop.weights, prop.total, prop.founders, use, b.basis);
        if (b.basis === "consent" && !t.passed)
          reject("a consent resolution is only valid once the yes votes carry it");
        const claimed = b.tally;
        if (
          claimed.yes !== t.yes ||
          claimed.no !== t.no ||
          claimed.abstain !== t.abstain ||
          claimed.total !== t.total ||
          claimed.passed !== t.passed
        ) {
          reject(
            `its tally does not match the ballots (recounted: yes ${String(t.yes)}, no ${String(t.no)}, abstain ${String(t.abstain)}, of ${String(t.total)}, ${t.passed ? "passed" : "failed"})`,
          );
        }
        // The action must still be possible now.
        if (t.passed && prop.body.action) checkAction(w, prop.body.action, prop.body, e, true);
        return;
      }
      case "milestone": {
        const lot = w.lots.get(b.lot) as LotState;
        const m = lot.vesting?.milestones.find((x) => x.id === b.milestone);
        if (b.milestone in lot.resolved) reject("that milestone is already resolved");
        if (m && m.deadline !== null && e > m.deadline)
          reject("the milestone's deadline has passed");
        return;
      }
      case "rekey": {
        const holds = [...w.lots.values()].some((l) => l.holder === b.from);
        const seat = w.seats.get(b.from);
        if (!holds && !seat) reject("the old address holds nothing here");
        const there = w.seats.get(b.to);
        if (there?.status === "seated") reject("the new address already holds a seat");
        if (there) reject("the new address held a seat before");
        return;
      }
      case "resign": {
        if (w.seats.get(b.address)?.status !== "seated") reject("that address holds no seat");
        return;
      }
    }
  }

  function enact(r: SignedRecord, b: RegisterBody, e: Height, signers: Address[]) {
    w.seq += 1;
    switch (b.type) {
      case "issue":
        addLots(w, r.id, b.issuances, e);
        if (b.authority !== "founders") {
          const p = [...w.proposals.values()].find((x) => x.resolution === b.authority);
          if (p) p.issued = r.id;
        }
        return;
      case "proposal": {
        const weights = Object.fromEntries(
          [...weightsAt(w, e)].sort(([a], [z]) => (a < z ? -1 : 1)),
        );
        const total = Object.values(weights).reduce((s, x) => s + x, 0);
        w.snapshotSeq.set(r.id, w.seq);
        w.proposals.set(r.id, {
          id: r.id,
          body: b,
          proposer: signers,
          opened: e,
          // Every vote gets the charter's full minimum period from the block it took effect, however
          // early its author claimed to have written it.
          closes: Math.max(b.closes, e + w.charter.voting.min_period_blocks),
          rule: w.charter.decisions[b.decision],
          weights,
          total,
          founders: seated(w).sort(),
          ballots: [],
          tally: { yes: 0, no: 0, abstain: 0, total, passed: false },
          status: "open",
          resolution: null,
          passed: null,
          enacted: false,
          issued: null,
        });
        return;
      }
      case "resolution": {
        const p = w.proposals.get(b.proposal) as ProposalState;
        p.status = "resolved";
        p.resolution = r.id;
        p.passed = b.tally.passed;
        if (!b.tally.passed || !p.body.action) return;
        p.enacted = true;
        const a = p.body.action;
        if (a.type === "amend") {
          w.charter = a.charter;
          w.charters.push({ version: a.charter.version, record: r.id, effective: e });
        } else if (a.type === "remove_founder") {
          endSeat(
            w,
            w.seats.get(current(w, a.address)) as SeatState,
            e,
            p.body.decision === "founder_remove_cause" ? "removed_for_cause" : "removed",
            r.id,
          );
        } else if (a.type === "appoint_founder") {
          const before = w.seats.get(a.founder.address);
          if (before) {
            // A former founder comes back: the same seat, a new term, its history kept.
            before.name = a.founder.name;
            before.role = a.founder.role;
            before.status = "seated";
            before.ended_at = null;
            before.term += 1;
            before.term_start = e;
            before.term_end = e + w.charter.founders.term_blocks;
            before.history.push({ height: e, event: "seated again", record: r.id });
          } else {
            w.seats.set(
              a.founder.address,
              newSeat(a.founder, e, w.charter.founders.term_blocks, r.id),
            );
          }
          openSpan(w, a.founder.address, e);
        } else if (a.type === "renew_founder") {
          const s = w.seats.get(current(w, a.address)) as SeatState;
          const boundary = s.term_end;
          if (s.status === "lapsed" && s.ended_at === boundary) {
            // Renewed after the term ran out: the new term starts where the old one ended.
            s.status = "seated";
            s.ended_at = null;
            const ended = w.spans.find((x) => x.address === s.address && x.to === boundary);
            if (ended) {
              ended.to = null;
              ended.ended = null;
            } else openSpan(w, s.address, boundary);
            for (const l of w.lots.values()) {
              if (l.holder === s.address && l.stop === boundary && l.stop_reason === "lapsed") {
                l.stop = null;
                l.stop_reason = null;
                l.cancel_at_stop = false;
              }
            }
          }
          s.term = a.term;
          s.term_start = boundary;
          s.term_end = boundary + w.charter.founders.term_blocks;
          s.history.push({ height: e, event: `renewed for term ${String(a.term)}`, record: r.id });
          // A renewal recorded more than a term late starts a term that has already run out: lapse
          // it at its end, as REGISTER §8.4 says, before anything after it acts on the seat.
          lapseUpTo(w, e);
        } else if (a.type === "milestone") {
          (w.lots.get(a.lot) as LotState).resolved[a.milestone] = e;
        }
        // spend: an authorization on the record; the money moves under the treasury rules.
        return;
      }
      case "milestone":
        (w.lots.get(b.lot) as LotState).resolved[b.milestone] = e;
        return;
      case "rekey": {
        w.rekeys.push({ from: b.from, to: b.to, effective: e, seq: w.seq });
        for (const l of w.lots.values()) if (l.holder === b.from) l.holder = b.to;
        const s = w.seats.get(b.from);
        if (s) {
          w.seats.delete(b.from);
          if (s.status === "seated") {
            closeSpan(w, b.from, e, "moved", b.to);
            openSpan(w, b.to, e);
          }
          s.address = b.to;
          s.history.push({ height: e, event: `moved to a new key`, record: r.id });
          w.seats.set(b.to, s);
        }
        return;
      }
      case "resign":
        endSeat(w, w.seats.get(b.address) as SeatState, e, "resigned", r.id);
        return;
    }
  }

  /**
   * The state as it would be at `h`, for checking an entry there without committing to it: `w`
   * itself when no term ends by then, otherwise a copy with those lapses applied.
   */
  function viewAt(h: Height): Work {
    if (h <= w.height) return w;
    const lapses = [...w.seats.values()].some((s) => s.status === "seated" && s.term_end <= h);
    if (!lapses) return w;
    const v = cloneWork(w);
    advance(v, h);
    return v;
  }

  const listEntry = (
    r: SignedRecord,
    status: EntryStatus,
    effective: Height | null,
    reason: string | null,
    flagged = false,
  ) => {
    entries.push({
      id: r.id,
      type: r.body.type,
      effective,
      provisional: flagged,
      status,
      reason,
      signers: [...r.signatures.keys()],
    });
    if (status === "rejected" || status === "orphaned")
      issues.push({ record: r.id, type: r.body.type, reason: reason as string });
  };

  // --- walk the register ---
  // Every candidate for the next place is judged against its own view of the state; the real state
  // changes only once one is chosen, so the choice depends on the records alone, never their order,
  // and a record that is never chosen has no effect at all.
  let head = venture;
  let headEffective = formEffective;
  let headDeclared = formation.height;
  for (;;) {
    const candidates = byPrev.get(head) ?? [];
    if (candidates.length === 0) break;
    const complete: {
      r: SignedRecord;
      b: RegisterBody;
      done: number;
      base: number;
      req: Requirement;
    }[] = [];
    for (const r of candidates) {
      const b = r.body as RegisterBody;
      try {
        if (b.height < headDeclared) reject("its height is lower than the entry before it");
        const base = Math.max(headEffective, b.height);
        const h = Math.min(base, at);
        const req = requirementFor(viewAt(h), r, b, h);
        const done = completion(r, req);
        if (done === undefined) {
          const missing = req.all.filter((a) => !r.signatures.has(a));
          reject(
            missing.length ? `not yet signed by ${missing.join(", ")}` : "no qualifying signature",
          );
        }
        if ((done as number) !== INF && (done as number) < b.height)
          reject("it claims a height after the block that anchors it");
        complete.push({ r, b, done: done as number, base, req });
      } catch (e) {
        if (!(e instanceof Reject)) throw e;
        listEntry(r, "rejected", null, e.message);
      }
    }
    complete.sort((x, y) => x.done - y.done || (x.r.id < y.r.id ? -1 : 1));
    let chosen: { c: (typeof complete)[number]; view: Work; e: Height } | undefined;
    const refused = new Set<RecordId>();
    for (const c of complete) {
      const e = Math.max(c.done, c.base);
      if (e === INF || e > at) continue;
      const view = viewAt(e);
      try {
        validate(view, c.r, c.b, e);
        chosen = { c, view, e };
        break;
      } catch (err) {
        if (!(err instanceof Reject)) throw err;
        refused.add(c.r.id);
        listEntry(c.r, "rejected", null, err.message);
      }
    }
    const rest = complete.filter((c) => c !== chosen?.c && !refused.has(c.r.id));
    if (!chosen) {
      for (const c of rest) {
        const e = Math.max(c.done, c.base);
        if (e === INF) listEntry(c.r, "pending", null, "waiting for a Bitcoin anchor");
        else listEntry(c.r, "later", e, null);
      }
      break;
    }
    const { c, e } = chosen;
    w = chosen.view;
    advance(w, e);
    enact(c.r, c.b, e, [...c.r.signatures.keys()]);
    listEntry(c.r, "applied", e, null, reliesOnUnanchored(c.r, c.req));
    for (const o of rest)
      listEntry(o.r, "orphaned", null, "another entry took this place in the register first");
    head = c.r.id;
    headEffective = e;
    headDeclared = c.b.height;
  }
  advance(w, at);

  // --- tallies as of `at` ---
  for (const p of w.proposals.values()) {
    // Before the close, the ballots anchored by `at` (or, provisionally, signed) are the running count.
    const { counted, all } = onTime(w, p);
    p.ballots = all.sort((a, b) =>
      a.voter < b.voter ? -1 : a.voter > b.voter ? 1 : a.id < b.id ? -1 : 1,
    );
    p.tally = count(p.rule, p.weights, p.total, p.founders, counted, "deadline");
    if (p.status !== "resolved" && at > p.closes) p.status = "closed";
  }

  // --- updates: only a founder seated at the time counts as an author ---
  // "The time" is the update's anchor. Before it has one, a provisional fold takes the height the
  // author declared, but only from a seat that is still held or that ended because its term ran
  // out: a founder who resigned or was removed cannot write into the past. A seat that moved to a
  // new key is followed to it, so a founder who posts and then changes keys keeps their update,
  // while one who changes keys and then resigns does not. Once anchored, an update counts if its
  // key held the seat when Bitcoin dated it.
  const stillHeld = (span: Work["spans"][number], depth = 0): boolean => {
    if (span.to === null || span.ended === "term") return true;
    if (span.ended !== "moved" || !span.next || depth > w.spans.length) return false;
    const after = w.spans.find((x) => x.address === span.next && x.from === span.to);
    return after ? stillHeld(after, depth + 1) : false;
  };
  const heldSeat = (a: Address, h: Height, pending: boolean) =>
    w.spans.some(
      (x) => x.address === a && x.from <= h && h <= (x.to ?? INF) && (!pending || stillHeld(x)),
    );
  const keptUpdates: VentureState["updates"] = [];
  for (const u of updates) {
    const r = byId.get(u.id) as SignedRecord;
    let best: { author: Address; anchored: Height | null; time: number } | null = null;
    let dated = false;
    for (const [a, anchor] of r.signatures) {
      if (anchor !== null && anchor > at) continue;
      const pending = anchor === null;
      if (pending && !provisional) continue;
      const time = pending ? u.body.height : anchor;
      dated = true;
      if (heldSeat(a, time, pending) && (!best || time < best.time))
        best = { author: a, anchored: anchor, time };
    }
    if (!best) {
      if (dated) {
        issues.push({
          record: u.id,
          type: "update",
          reason: "not signed by a founder seated at the time",
        });
      }
      continue;
    }
    if (best.time <= at) keptUpdates.push({ ...u, author: best.author, anchored: best.anchored });
  }
  keptUpdates.sort((a, b) => b.body.height - a.body.height || (a.id < b.id ? -1 : 1));

  return {
    ...freeze(w, keptUpdates, at, provisional, venture, entries, issues, formation),
    head,
    witness,
  };
}

function freeze(
  w: Work,
  updates: VentureState["updates"],
  at: Height,
  provisional: boolean,
  venture: RecordId,
  entries: EntryState[],
  issues: Issue[],
  formation: FormationBody,
): VentureState {
  const lots = [...w.lots.values()].map((l) => ({ ...l, now: vestedAt(lotFacts(l), at) }));
  lots.sort((a, b) => (a.id < b.id ? -1 : 1));
  const holders = new Map<Address, HolderState>();
  let totalVotes = 0;
  let totalOutstanding = 0;
  for (const l of lots) {
    const h = holders.get(l.holder) ?? {
      address: l.holder,
      names: [],
      by_class: {},
      outstanding: 0,
      vested: 0,
      votes: 0,
      votes_bp: 0,
    };
    if (!h.names.includes(l.name)) h.names.push(l.name);
    const bc = h.by_class[l.class] ?? { outstanding: 0, vested: 0, unvested: 0 };
    bc.outstanding += l.now.outstanding;
    bc.vested += l.now.vested;
    bc.unvested += l.now.unvested;
    h.by_class[l.class] = bc;
    h.outstanding += l.now.outstanding;
    h.vested += l.now.vested;
    const counted = w.charter.voting.unvested_votes ? l.now.outstanding : l.now.vested;
    const v = counted * votesPerShare(w, l.class, at);
    h.votes += v;
    totalVotes += v;
    totalOutstanding += l.now.outstanding;
    holders.set(l.holder, h);
  }
  const holderList = [...holders.values()]
    .filter((h) => h.outstanding > 0)
    .map((h) => ({
      ...h,
      votes_bp: totalVotes ? Number((BigInt(h.votes) * 10_000n) / BigInt(totalVotes)) : 0,
    }))
    .sort(
      (a, b) =>
        b.votes - a.votes || b.outstanding - a.outstanding || (a.address < b.address ? -1 : 1),
    );
  const outstanding = new Map<string, number>();
  for (const l of lots)
    outstanding.set(l.class, (outstanding.get(l.class) ?? 0) + l.now.outstanding);
  return {
    venture,
    name: formation.name,
    entity: formation.entity,
    formed: w.formed,
    at,
    provisional,
    head: venture,
    charter: w.charter,
    charters: w.charters,
    classes: w.charter.classes.map((c) => ({
      id: c.id,
      name: c.name,
      authorized: c.authorized,
      outstanding: outstanding.get(c.id) ?? 0,
      votes_per_share: votesPerShare(w, c.id, at),
    })),
    lots,
    holders: holderList,
    seats: [...w.seats.values()].sort(
      (a, b) => a.term_start - b.term_start || (a.address < b.address ? -1 : 1),
    ),
    proposals: [...w.proposals.values()].sort(
      (a, b) => a.opened - b.opened || (a.id < b.id ? -1 : 1),
    ),
    updates,
    entries,
    issues,
    totals: { outstanding: totalOutstanding, votes: totalVotes },
    // Filled in by fold(), which knows the witness's chain.
    witness: null,
  };
}
