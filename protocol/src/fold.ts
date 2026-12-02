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
   * The provisional view of "now": an unanchored signature counts as if anchored at `at`. Without
   * it, unanchored signatures do not count yet and the register stops at the first entry that
   * needs one.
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
  /** When each address held a seated founder seat, ends inclusive: who could speak for the venture. */
  spans: { address: Address; from: Height; to: Height | null }[];
  /** Key changes, old address to new: a vote about a founder follows their seat to a new key. */
  moved: Map<Address, Address>;
  /** Effective height reached so far: lapses up to here have been processed. */
  height: Height;
}

function openSpan(w: Work, address: Address, from: Height) {
  w.spans.push({ address, from, to: null });
}

function closeSpan(w: Work, address: Address, to: Height) {
  const s = w.spans.find((x) => x.address === address && x.to === null);
  if (s) s.to = to;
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

/** Where an address's seat and holdings are now, following every key change since. */
function current(w: Work, a: Address): Address {
  let x = a;
  for (let i = 0; i < 1000 && w.moved.has(x); i++) x = w.moved.get(x) as Address;
  return x;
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
  closeSpan(w, s.address, h);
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
  for (;;) {
    let next: SeatState | undefined;
    for (const s of w.seats.values()) {
      if (s.status === "seated" && s.term_end <= h && (!next || s.term_end < next.term_end))
        next = s;
    }
    if (!next) break;
    endSeat(w, next, next.term_end, "lapsed", null);
  }
  w.height = h;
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

export function fold(records: readonly SignedRecord[], opts: FoldOptions): VentureState {
  const { at, provisional } = opts;
  const anchorOf = (h: Height | null | undefined): number =>
    h === undefined ? INF : h === null ? (provisional ? at : INF) : h;

  /** Height a record became complete under a requirement, or INF; undefined if a signer is missing. */
  function completion(r: SignedRecord, req: Requirement): number | undefined {
    let h = Number.NEGATIVE_INFINITY;
    for (const a of req.all) {
      if (!r.signatures.has(a)) return undefined;
      h = Math.max(h, anchorOf(r.signatures.get(a)));
    }
    for (const g of req.groups) {
      const anchors: number[] = [];
      for (const [a, anchor] of r.signatures) {
        if (g.of === "anyone" || g.of.includes(a)) anchors.push(anchorOf(anchor));
      }
      if (anchors.length < g.k) return undefined;
      anchors.sort((x, y) => x - y);
      // The group is satisfied when its k-th signature is anchored.
      h = Math.max(h, anchors[g.k - 1] as number);
    }
    return h === Number.NEGATIVE_INFINITY ? anchorOf(null) : h;
  }

  const isProvisional = (r: SignedRecord, req: Requirement): boolean =>
    [...r.signatures].some(
      ([a, anchor]) => anchor === null && (req.all.includes(a) || req.groups.length > 0),
    );

  /** The registrar's signatures, as a requirement group. */
  const registrarGroup = (): Requirement["groups"][number] => {
    const reg = w.charter.registrar;
    return reg.by === "founders"
      ? { of: seated(w), k: registrarK(reg.threshold, seated(w).length) }
      : { of: reg.addresses, k: reg.threshold };
  };

  // --- formation ---
  const formations = records.filter((r) => r.body.type === "formation");
  if (formations.length !== 1)
    throw new FoldError(
      `expected exactly one formation record, found ${String(formations.length)}`,
    );
  const fr = formations[0] as SignedRecord;
  const formation = fr.body as FormationBody;
  const venture = fr.id;
  const issues: Issue[] = [];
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

  const w: Work = {
    venture,
    formation,
    formed: formation.height,
    charter: formation.charter,
    charters: [],
    lots: new Map(),
    seats: new Map(),
    proposals: new Map(),
    spans: [],
    moved: new Map(),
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
    return { ...state0(), head: venture };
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
    provisional: isProvisional(fr, formReq),
    status: "applied",
    reason: null,
    signers: [...fr.signatures.keys()],
  });

  // --- index the rest ---
  const byPrev = new Map<RecordId, SignedRecord[]>();
  const ballotsByProposal = new Map<RecordId, SignedRecord[]>();
  const updates: VentureState["updates"] = [];
  const seen = new Set<RecordId>([venture]);
  for (const r of records) {
    if (r === fr) continue;
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const b = r.body;
    if (b.type === "formation") continue;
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
      updates.push({
        id: r.id,
        body: b,
        author: [...r.signatures.keys()][0] ?? "",
        anchored: null,
      });
    } else {
      const list = byPrev.get(b.prev) ?? [];
      list.push(r);
      byPrev.set(b.prev, list);
    }
  }

  // --- ballots for a proposal, one per voter ---
  function ballotsFor(p: ProposalState): {
    chosen: Map<Address, { r: SignedRecord; anchor: number }>;
    all: BallotState[];
  } {
    const chosen = new Map<Address, { r: SignedRecord; anchor: number }>();
    const all: BallotState[] = [];
    for (const r of ballotsByProposal.get(p.id) ?? []) {
      const b = r.body as BallotBody;
      const weight = p.weights[b.voter] ?? 0;
      const signed = r.signatures.has(b.voter);
      const anchored = signed ? (r.signatures.get(b.voter) ?? null) : null;
      const st: BallotState = {
        id: r.id,
        voter: b.voter,
        choice: b.choice,
        weight,
        anchored,
        counted: false,
        note: null,
      };
      all.push(st);
      if (!signed) {
        st.note = "not signed by the voter";
        continue;
      }
      if (weight === 0 && !(p.rule.by === "founders" && p.founders.includes(b.voter))) {
        st.note = "no votes at the snapshot";
        continue;
      }
      const anchor = anchorOf(anchored);
      const prev = chosen.get(b.voter);
      if (!prev || anchor < prev.anchor || (anchor === prev.anchor && r.id < prev.r.id))
        chosen.set(b.voter, { r, anchor });
    }
    for (const st of all) {
      const c = chosen.get(st.voter);
      if (c && c.r.id !== st.id && st.note === null)
        st.note =
          anchorOf(st.anchored) === c.anchor
            ? "anchored in the same block as this voter's other ballot, which counts (the lower record id wins)"
            : "this voter's earlier ballot counts";
    }
    return { chosen, all };
  }

  function onTime(p: ProposalState) {
    const { chosen, all } = ballotsFor(p);
    const counted: { voter: Address; choice: BallotBody["choice"]; id: RecordId }[] = [];
    for (const [voter, c] of chosen) {
      if (c.anchor <= p.closes)
        counted.push({ voter, choice: (c.r.body as BallotBody).choice, id: c.r.id });
    }
    for (const st of all) {
      const c = chosen.get(st.voter);
      if (c?.r.id === st.id) {
        if (c.anchor <= p.closes) st.counted = true;
        else if (st.note === null)
          st.note =
            c.anchor === INF ? "waiting for its Bitcoin anchor" : "anchored after the vote closed";
      }
    }
    return { counted, all };
  }

  // --- validation of one register entry against the state at its head ---
  function requirementFor(r: SignedRecord, b: RegisterBody, h: Height): Requirement {
    switch (b.type) {
      case "issue": {
        // The registrar records every change of ownership; founders authorize unless a vote did.
        const founders = b.authority === "founders" ? seated(w) : [];
        return {
          all: [...new Set([...founders, ...recipients(b.issuances)])],
          groups: [registrarGroup()],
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
        return { all: [b.from, b.to], groups: [registrarGroup()] };
      case "resign":
        return { all: [b.address], groups: [] };
      default:
        void r;
        return reject("unknown register entry");
    }
  }

  function validate(_r: SignedRecord, b: RegisterBody, e: Height): void {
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
        const rule = c.decisions[b.decision];
        if (b.action) {
          if (!DECISION_FOR_ACTION[b.action.type].includes(b.decision))
            reject(`a ${b.action.type} action cannot be decided as ${b.decision}`);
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
          reject(`a ${b.decision} proposal needs an action`);
        }
        if (b.closes < b.height + c.voting.min_period_blocks) {
          reject(`the vote must stay open at least ${String(c.voting.min_period_blocks)} blocks`);
        }
        if (e >= b.closes) reject("the proposal took effect after its own vote closed");
        void rule;
        const a = b.action;
        if (a?.type === "amend") {
          if (a.charter.version !== c.version + 1)
            reject(`the amended charter must be version ${String(c.version + 1)}`);
          const out = outstandingByClass(w, e);
          for (const [id, n] of out) {
            const nc = a.charter.classes.find((x) => x.id === id);
            if (n > 0 && !nc)
              reject(`class "${id}" still has shares outstanding, so it cannot be removed`);
            if (nc && nc.authorized < n)
              reject(`class "${id}" would authorize fewer shares than are outstanding`);
          }
        } else if (a?.type === "issue") {
          checkIssuances(w, c, a.issuances, e);
        } else if (a?.type === "remove_founder") {
          if (w.seats.get(current(w, a.address))?.status !== "seated")
            reject("that address holds no seat");
        } else if (a?.type === "appoint_founder") {
          if (w.seats.get(a.founder.address)?.status === "seated")
            reject("that address already holds a seat");
        } else if (a?.type === "renew_founder") {
          const s = w.seats.get(current(w, a.address));
          if (!s) reject("that address has never held a seat");
          const seat = s as SeatState;
          const lapsedThisTerm = seat.status === "lapsed" && seat.ended_at === seat.term_end;
          if (seat.status !== "seated" && !lapsedThisTerm)
            reject("only a seated founder, or one whose term just ran out, can be renewed");
          if (a.term !== seat.term + 1) reject(`the next term is term ${String(seat.term + 1)}`);
          if (b.height < seat.term_end - c.founders.renewal_window_blocks)
            reject("the renewal window has not opened yet");
        } else if (a?.type === "milestone") {
          const lot = w.lots.get(a.lot);
          const m = lot?.vesting?.milestones.find((x) => x.id === a.milestone);
          if (!lot || !m) reject("no such lot or milestone");
          if (m?.resolver.by !== "vote")
            reject("this milestone is resolved by its counterparty's signature");
          if (lot && a.milestone in lot.resolved) reject("that milestone is already resolved");
        }
        return;
      }
      case "resolution": {
        const p = w.proposals.get(b.proposal);
        if (!p) reject("no such proposal in the register before this entry");
        const prop = p as ProposalState;
        if (prop.status === "resolved") reject("that proposal is already resolved");
        const { chosen } = ballotsFor(prop);
        const listed = new Set(b.ballots);
        let use: { voter: Address; choice: BallotBody["choice"] }[];
        if (b.basis === "deadline") {
          if (e <= prop.closes) reject("a deadline resolution must come after the vote closes");
          const { counted } = onTime(prop);
          const expect = counted.map((x) => x.id).sort();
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
          use = [];
          for (const id of b.ballots) {
            const found = [...chosen.values()].find((c) => c.r.id === id);
            if (!found) reject(`ballot ${id} is not its voter's counting ballot`);
            if ((found as { anchor: number }).anchor > prop.closes)
              reject(`ballot ${id} was anchored after the vote closed`);
            const fb = (found as { r: SignedRecord }).r.body as BallotBody;
            use.push({ voter: fb.voter, choice: fb.choice });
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
        if (t.passed && prop.body.action) {
          // The action must still be possible now.
          const a = prop.body.action;
          if (a.type === "issue") checkIssuances(w, w.charter, a.issuances, e);
          if (a.type === "amend" && a.charter.version !== w.charter.version + 1)
            reject("the charter changed since the proposal; this amendment is stale");
          if (
            a.type === "remove_founder" &&
            w.seats.get(current(w, a.address))?.status !== "seated"
          )
            reject("that founder no longer holds a seat");
          if (a.type === "renew_founder" && !w.seats.has(current(w, a.address)))
            reject("that founder no longer holds a seat");
        }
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
        if (w.seats.get(b.to)?.status === "seated") reject("the new address already holds a seat");
        return;
      }
      case "resign": {
        if (w.seats.get(b.address)?.status !== "seated") reject("that address holds no seat");
        return;
      }
    }
  }

  function enact(r: SignedRecord, b: RegisterBody, e: Height, signers: Address[]) {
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
          w.seats.set(
            a.founder.address,
            newSeat(a.founder, e, w.charter.founders.term_blocks, r.id),
          );
          openSpan(w, a.founder.address, e);
        } else if (a.type === "renew_founder") {
          const s = w.seats.get(current(w, a.address)) as SeatState;
          const boundary = s.term_end;
          if (s.status === "lapsed" && s.ended_at === boundary) {
            // Renewed after the term ran out: the new term starts where the old one ended.
            s.status = "seated";
            s.ended_at = null;
            const ended = w.spans.find((x) => x.address === s.address && x.to === boundary);
            if (ended) ended.to = null;
            else openSpan(w, s.address, boundary);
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
          w.height = Math.min(w.height, e);
          advance(w, e);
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
        w.moved.set(b.from, b.to);
        for (const l of w.lots.values()) if (l.holder === b.from) l.holder = b.to;
        const s = w.seats.get(b.from);
        if (s) {
          w.seats.delete(b.from);
          if (s.status === "seated") {
            closeSpan(w, b.from, e);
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

  // --- walk the register ---
  let head = venture;
  let headEffective = formEffective;
  let headDeclared = formation.height;
  for (;;) {
    const candidates = byPrev.get(head) ?? [];
    if (candidates.length === 0) break;
    const valid: {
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
        if (base <= at) advance(w, base);
        const req = requirementFor(r, b, Math.min(base, at));
        const done = completion(r, req);
        if (done === undefined) {
          const missing = req.all.filter((a) => !r.signatures.has(a));
          reject(
            missing.length ? `not yet signed by ${missing.join(", ")}` : "no qualifying signature",
          );
        }
        if ((done as number) !== INF && (done as number) < b.height)
          reject("it claims a height after the block that anchors it");
        valid.push({ r, b, done: done as number, base, req });
      } catch (e) {
        if (!(e instanceof Reject)) throw e;
        issues.push({ record: r.id, type: b.type, reason: e.message });
        entries.push({
          id: r.id,
          type: b.type,
          effective: null,
          provisional: false,
          status: "rejected",
          reason: e.message,
          signers: [...r.signatures.keys()],
        });
      }
    }
    valid.sort((x, y) => x.done - y.done || (x.r.id < y.r.id ? -1 : 1));
    let chosen: (typeof valid)[number] | undefined;
    for (const v of valid) {
      const e = Math.max(v.done, v.base);
      if (e === INF || e > at) continue;
      advance(w, e);
      try {
        validate(v.r, v.b, e);
        chosen = v;
        break;
      } catch (err) {
        if (!(err instanceof Reject)) throw err;
        issues.push({ record: v.r.id, type: v.b.type, reason: err.message });
        entries.push({
          id: v.r.id,
          type: v.b.type,
          effective: null,
          provisional: false,
          status: "rejected",
          reason: err.message,
          signers: [...v.r.signatures.keys()],
        });
      }
    }
    if (!chosen) {
      for (const v of valid) {
        const e = Math.max(v.done, v.base);
        entries.push({
          id: v.r.id,
          type: v.b.type,
          effective: e === INF ? null : e,
          provisional: false,
          status: e === INF ? "pending" : "later",
          reason: e === INF ? "waiting for a Bitcoin anchor" : null,
          signers: [...v.r.signatures.keys()],
        });
      }
      break;
    }
    const e = Math.max(chosen.done, chosen.base);
    const signers = [...chosen.r.signatures.keys()];
    enact(chosen.r, chosen.b, e, signers);
    entries.push({
      id: chosen.r.id,
      type: chosen.b.type,
      effective: e,
      provisional: isProvisional(chosen.r, chosen.req),
      status: "applied",
      reason: null,
      signers,
    });
    for (const v of valid) {
      if (v === chosen) continue;
      const reason = "another entry took this place in the register first";
      issues.push({ record: v.r.id, type: v.b.type, reason });
      entries.push({
        id: v.r.id,
        type: v.b.type,
        effective: null,
        provisional: false,
        status: "orphaned",
        reason,
        signers: [...v.r.signatures.keys()],
      });
    }
    head = chosen.r.id;
    headEffective = e;
    headDeclared = chosen.b.height;
  }
  advance(w, at);

  // --- tallies as of `at` ---
  for (const p of w.proposals.values()) {
    const { counted, all } = onTime(p);
    // Before the close, ballots anchored so far (or provisionally, signed so far) are the running count.
    p.ballots = all.sort((a, b) =>
      a.voter < b.voter ? -1 : a.voter > b.voter ? 1 : a.id < b.id ? -1 : 1,
    );
    p.tally = count(p.rule, p.weights, p.total, p.founders, counted, "deadline");
    if (p.status !== "resolved" && at > p.closes) p.status = "closed";
  }

  // --- updates: only a founder seated at the time counts as an author ---
  // "The time" is the update's anchor; before it has one, a provisional fold takes the height
  // the author declared. Seats are followed across key changes, so an update signed with a key a
  // founder has since replaced still counts, and one signed after a seat ended does not.
  const heldSeat = (a: Address, h: Height) =>
    w.spans.some((x) => x.address === a && x.from <= h && h <= (x.to ?? INF));
  const keptUpdates: VentureState["updates"] = [];
  for (const u of updates) {
    const r = records.find((x) => x.id === u.id) as SignedRecord;
    let best: { author: Address; anchored: Height | null; time: number } | null = null;
    let dated = false;
    for (const [a, anchor] of r.signatures) {
      const time = anchor !== null ? anchor : provisional ? u.body.height : INF;
      if (time === INF) continue;
      dated = true;
      if (heldSeat(a, time) && (!best || time < best.time))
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

  return { ...freeze(w, keptUpdates, at, provisional, venture, entries, issues, formation), head };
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
  };
}
