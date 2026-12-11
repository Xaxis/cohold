/**
 * What the MCP tools answer, as plain JSON: a venture's state, its votes, its records, a charter in
 * words. Pure functions over the fold's output, with the same words the pages use (explain,
 * ruleText, passingWords, clocksOf), so an app and the site never disagree.
 */
import {
  type Charter,
  DECISION_NAMES,
  type DecisionKey,
  explain,
  type Finding,
  type ProposalState,
  type RecordBody,
  ruleText,
  SECTION_TITLES,
  type VentureState,
} from "@cohold/protocol";
import { whenBlock } from "../../components/format.ts";
import { clocksOf } from "../../lib/clocks.ts";
import { passingWords } from "../../lib/resolve.ts";

const pct = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
const short = (s: string) => (s.length > 20 ? `${s.slice(0, 10)}...${s.slice(-6)}` : s);

/** The charter's decision rules and every rule in plain sentences. */
export function charterWords(c: Charter) {
  return {
    version: c.version,
    decision_rules: (Object.keys(c.decisions) as DecisionKey[]).map((k) => ({
      decision: k,
      what: DECISION_NAMES[k],
      rule: ruleText(c.decisions[k]),
    })),
    rules: explain(c).map((s) => ({
      section: SECTION_TITLES[s.section] ?? s.section,
      text: s.text,
      enforced_by_the_register: s.machine,
    })),
  };
}

export function findingsWords(f: Finding[]) {
  return f.map((x) => ({ level: x.level, where: x.path, text: x.text }));
}

export function nameOf(s: VentureState, address: string): string {
  return (
    s.holders.find((h) => h.address === address)?.names[0] ??
    s.seats.find((x) => x.address === address)?.name ??
    short(address)
  );
}

/** A vote in brief: what it decides, under which rule, and where the count stands. */
export function voteBrief(p: ProposalState, tip: number, url: string) {
  return {
    id: p.id,
    title: p.body.title,
    decision: p.body.decision,
    decides: DECISION_NAMES[p.body.decision],
    action: p.body.action?.type ?? null,
    rule: ruleText(p.rule),
    opened_at_block: p.opened,
    closes_at_block: p.closes,
    closes: whenBlock(p.closes, tip),
    status: p.status,
    passed: p.passed,
    passing_now: p.status === "resolved" ? null : p.tally.passed,
    count: {
      yes: p.tally.yes,
      no: p.tally.no,
      abstain: p.tally.abstain,
      of_all_votes: p.tally.total,
    },
    url,
  };
}

/** A vote in full: the brief, the text and action, what passing takes, and each ballot. */
export function voteDetail(s: VentureState, p: ProposalState, tip: number, url: string) {
  return {
    ...voteBrief(p, tip, url),
    text: p.body.text,
    action: p.body.action,
    what_passing_takes: passingWords(p),
    proposed_by: p.proposer.map((a) => nameOf(s, a)),
    ballots: p.ballots.map((b) => ({
      id: b.id,
      voter: nameOf(s, b.voter),
      address: b.voter,
      choice: b.choice,
      weight: b.weight,
      counted: b.counted,
      anchored_at_block: b.anchored,
      note: b.note,
    })),
    enacted: p.enacted,
    resolution: p.resolution,
  };
}

export interface VentureLinks {
  origin: string;
  slug: string;
}

/** A venture's state now: owners, vesting, seats, votes, the charter, the witness. */
export function ventureState(s: VentureState, tip: number, root: string, l: VentureLinks) {
  const base = `${l.origin}/v/${l.slug}`;
  const seated = new Set(s.seats.filter((x) => x.status === "seated").map((x) => x.address));
  return {
    name: s.name,
    id: s.venture,
    slug: l.slug,
    url: base,
    formed_at_block: s.formed,
    as_of_block: tip,
    state_root: root,
    entity: s.entity,
    totals: { shares: s.totals.outstanding, votes: s.totals.votes },
    classes: s.classes.map((c) => ({
      id: c.id,
      name: c.name,
      authorized: c.authorized,
      outstanding: c.outstanding,
      votes_per_share: c.votes_per_share,
    })),
    owners: s.holders.slice(0, 200).map((h) => ({
      name: h.names[0] ?? null,
      address: h.address,
      founder: seated.has(h.address),
      shares: h.outstanding,
      vested: h.vested,
      unvested: h.outstanding - h.vested,
      votes: h.votes,
      vote_share: pct(h.votes_bp),
      vesting: s.lots
        .filter((x) => x.holder === h.address && x.vesting)
        .map((x) => ({
          class: x.class,
          shares: x.now.outstanding,
          vested_now: x.now.vested,
          unvested_now: x.now.unvested,
          cancelled: x.now.cancelled,
          starts_at_block: x.vesting?.start ?? null,
          cliff_at_block: x.vesting ? x.vesting.start + x.vesting.cliff_blocks : null,
          fully_vested_at_block: x.vesting ? x.vesting.start + x.vesting.duration_blocks : null,
          stopped_at_block: x.stop,
          stop_reason: x.stop_reason,
        })),
    })),
    owners_not_shown: Math.max(0, s.holders.length - 200),
    founders: s.seats.map((x) => ({
      name: x.name,
      role: x.role,
      address: x.address,
      status: x.status,
      term: x.term,
      term_started_at_block: x.term_start,
      term_ends_at_block: x.term_end,
      term_ends: whenBlock(x.term_end, tip),
      ended_at_block: x.ended_at,
    })),
    votes: {
      open: s.proposals
        .filter((p) => p.status !== "resolved")
        .map((p) => voteBrief(p, tip, `${base}/p/${p.id}`)),
      past: s.proposals
        .filter((p) => p.status === "resolved")
        .map((p) => voteBrief(p, tip, `${base}/p/${p.id}`)),
    },
    charter: charterWords(s.charter),
    witness: s.witness
      ? {
          address: s.witness.address,
          checkpoints: s.witness.checkpoints,
          last_at_block: s.witness.last,
          silent_since_block: s.witness.silent_from,
          signatures_waiting: s.witness.waiting,
          listed_but_unpublished: s.witness.unpublished,
        }
      : "none: a record signed in private could be shown later and change this state",
    latest_updates: s.updates.slice(-5).map((u) => ({
      id: u.id,
      title: u.body.title,
      by: nameOf(s, u.author),
      at_block: u.body.height,
      anchored_at_block: u.anchored,
    })),
    refused_records: s.issues.map((i) => ({ id: i.record, type: i.type, reason: i.reason })),
  };
}

/** What falls due next, in blocks and words. */
export function clockWords(s: VentureState, tip: number, limit: number) {
  return clocksOf(s, tip)
    .slice(0, limit)
    .map((c) => ({ at_block: c.h, when: whenBlock(c.h, tip), what: c.what, kind: c.kind }));
}

/** One line on what a record says. */
export function recordLine(b: RecordBody, s: VentureState | null): string {
  const who = (a: string) => (s ? nameOf(s, a) : short(a));
  const n = (x: number) => x.toLocaleString("en-US");
  switch (b.type) {
    case "formation":
      return `Forms "${b.name}" with ${String(b.founders.length)} founder(s) and ${n(b.issuances.reduce((t, i) => t + i.shares, 0))} shares.`;
    case "issue":
      return `Issues ${b.issuances.map((i) => `${n(i.shares)} shares to ${i.name || short(i.holder)}`).join(", ")}${b.authority === "founders" ? ", by the founders" : `, as vote ${short(b.authority)} decided`}.`;
    case "proposal":
      return `Opens a vote: "${b.title}" (${DECISION_NAMES[b.decision]}), closing at block ${n(b.closes)}.`;
    case "resolution":
      return `Records the result of vote ${short(b.proposal)}: ${b.tally.passed ? "passed" : "did not pass"} (yes ${n(b.tally.yes)}, no ${n(b.tally.no)}, abstain ${n(b.tally.abstain)} of ${n(b.tally.total)}).`;
    case "ballot":
      return `A ballot: ${b.choice} on vote ${short(b.proposal)}, by ${who(b.voter)}.`;
    case "update":
      return `A founders' update: "${b.title}".`;
    case "rekey":
      return `Moves what ${who(b.from)} holds to a new key, ${short(b.to)}.`;
    case "resign":
      return `${who(b.address)} resigns their founder seat.`;
    case "milestone":
      return `Milestone ${b.milestone} on ${b.lot} is met.`;
    case "checkpoint":
      return `The witness lists ${String(b.seen.length)} signature(s).`;
  }
}
