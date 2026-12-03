/**
 * The charter in plain words. Every machine rule renders to one sentence, keyed by the path of the
 * rule it comes from, so a redline can be shown as sentence-level changes and every sentence can
 * point at the exact field a verifier checks.
 */
import type { Charter, DecisionKey, DecisionRule } from "./types.ts";
import { blocksToWords } from "./vesting.ts";

export interface Sentence {
  /** The rule's path in the charter, e.g. `decisions.amend` or `founders.term_blocks`. */
  path: string;
  section: string;
  text: string;
  /**
   * true when the fold enforces the rule: ownership, seats, decisions and votes. false for rules
   * the company keeps itself, outside this software for now (owner protections, the treasury,
   * transfers and exits), and for free-text clauses.
   */
  machine: boolean;
}

/** Sections whose rules the fold does not enforce yet: the company keeps them. */
const KEPT_BY_THE_COMPANY = new Set(["protections", "treasury", "transfers", "exits"]);

export const SECTION_TITLES: Record<string, string> = {
  registrar: "The register",
  classes: "Share classes",
  founders: "Founders",
  decisions: "Who decides what",
  voting: "How votes work",
  protections: "Owner protections",
  treasury: "Treasury",
  transfers: "Transfers",
  exits: "Exits",
  clauses: "Other clauses",
};

export const DECISION_NAMES: Record<DecisionKey, string> = {
  general: "an ordinary resolution",
  spend: "spending above the treasury limit",
  issue: "issuing new shares",
  amend: "changing this charter",
  founder_renew: "renewing a founder's term",
  founder_remove: "removing a founder without cause",
  founder_remove_cause: "removing a founder for cause",
  founder_appoint: "appointing a new founder",
  milestone: "agreeing a milestone was met",
  sale: "selling or merging the company",
  dissolve: "dissolving the company",
};

export function pct(bp: number): string {
  if (bp === 5000) return "half";
  if (bp === 6666 || bp === 6667) return "two thirds";
  if (bp === 7500) return "three quarters";
  if (bp === 10_000) return "all";
  const s = (bp / 100).toFixed(2).replace(/\.?0+$/, "");
  return `${s}%`;
}

export function ruleText(rule: DecisionRule): string {
  if (rule.by === "founders") return "every seated founder must agree";
  const parts = [`more than ${pct(rule.threshold_bp)} of the votes cast must be yes`];
  if (rule.quorum_bp > 0) parts.push(`at least ${pct(rule.quorum_bp)} of all votes must take part`);
  if (rule.founder_consent) parts.push("and every seated founder must vote yes");
  return parts.join(", ");
}

const num = (n: number) => n.toLocaleString("en-US");

export function explain(c: Charter): Sentence[] {
  const out: Sentence[] = [];
  const add = (section: string, path: string, text: string) =>
    out.push({ section, path, text, machine: !KEPT_BY_THE_COMPANY.has(section) });

  add(
    "registrar",
    "registrar",
    c.registrar.by === "founders"
      ? `The register of who owns what is kept by the founders: ${c.registrar.threshold === "majority" ? "a majority of the seated founders" : c.registrar.threshold === 1 ? "any one seated founder" : `any ${String(c.registrar.threshold)} seated founders`} must sign each change, and only a change these rules allow.`
      : `The register of who owns what is kept by ${String(c.registrar.addresses.length)} named key${c.registrar.addresses.length === 1 ? "" : "s"}, ${String(c.registrar.threshold)} of which must sign each change. They can record only changes these rules allow.`,
  );
  add(
    "registrar",
    "witness",
    c.witness
      ? `Every signature is published through a witness, key ${c.witness.address}, which lists it in a signed checkpoint. A signature counts from when it was both anchored in Bitcoin and listed, so a record kept private and shown later counts only from then. If the witness goes ${blocksToWords(c.witness.grace_blocks)} (${num(c.witness.grace_blocks)} blocks) without a checkpoint, it stops counting: signatures then count from their anchors alone, never from before that. The witness cannot be changed.`
      : "There is no witness: a signature counts from its Bitcoin anchor alone, so a record signed and anchored in private can be shown later and undo what others built on, even a vote already resolved.",
  );

  for (const [i, k] of c.classes.entries()) {
    let t = `${k.name} shares: up to ${num(k.authorized)} may exist, each with ${k.votes_per_share === 0 ? "no vote" : k.votes_per_share === 1 ? "one vote" : `${String(k.votes_per_share)} votes`}`;
    if (k.sunset) {
      t += `. That ends ${blocksToWords(k.sunset.after_blocks)} (${num(k.sunset.after_blocks)} blocks) after formation, when each share carries ${k.sunset.then_votes_per_share === 1 ? "one vote" : `${String(k.sunset.then_votes_per_share)} votes`}`;
    }
    add("classes", `classes[${String(i)}]`, `${t}.`);
  }

  const f = c.founders;
  add(
    "founders",
    "founders.term_blocks",
    `A founder's seat lasts one term of ${num(f.term_blocks)} blocks (${blocksToWords(f.term_blocks)}). It is not for life.`,
  );
  add(
    "founders",
    "founders.renewal_window_blocks",
    `A renewal vote can open ${num(f.renewal_window_blocks)} blocks (${blocksToWords(f.renewal_window_blocks)}) before a term ends. To renew, ${ruleText(c.decisions.founder_renew)}. If no renewal passes, the seat ends with the term.`,
  );
  add(
    "founders",
    "decisions.founder_remove",
    `Owners can remove a founder without cause. For that, ${ruleText(c.decisions.founder_remove)}.`,
  );
  add(
    "founders",
    "decisions.founder_remove_cause",
    `Owners can remove a founder for cause. For that, ${ruleText(c.decisions.founder_remove_cause)}.`,
  );
  add(
    "founders",
    "founders.vested_shares_survive_removal",
    "Losing a seat never takes away shares that have already vested. Control and ownership are separate.",
  );
  add(
    "founders",
    "founders.on_leave",
    f.on_leave === "cancel_unvested"
      ? "When a founder's seat ends, their shares that have not vested yet are cancelled."
      : "When a founder's seat ends, their unvested shares keep vesting on schedule.",
  );
  if (f.accelerate_on_removal_without_cause_bp > 0) {
    add(
      "founders",
      "founders.accelerate_on_removal_without_cause_bp",
      `A founder removed without cause vests ${pct(f.accelerate_on_removal_without_cause_bp)} of their unvested shares at once.`,
    );
  }

  const order: DecisionKey[] = [
    "general",
    "issue",
    "spend",
    "amend",
    "founder_appoint",
    "milestone",
    "sale",
    "dissolve",
  ];
  for (const k of order) {
    add("decisions", `decisions.${k}`, `For ${DECISION_NAMES[k]}, ${ruleText(c.decisions[k])}.`);
  }

  add(
    "voting",
    "voting.min_period_blocks",
    `Every vote stays open at least ${num(c.voting.min_period_blocks)} blocks (${blocksToWords(c.voting.min_period_blocks)}). A ballot counts when a Bitcoin block at or before the closing height anchors it.`,
  );
  add(
    "voting",
    "voting.unvested_votes",
    c.voting.unvested_votes
      ? "Shares vote from the day they are issued, vested or not."
      : "Only vested shares vote.",
  );
  add(
    "voting",
    "voting.snapshot",
    "Voting power is counted at the moment a proposal enters the register, so nobody can buy votes after seeing it.",
  );

  const p = c.protections;
  add(
    "protections",
    "protections.preemptive_rights",
    p.preemptive_rights
      ? "Before new shares go to anyone else, existing owners may buy their pro rata share on the same terms."
      : "Owners have no right to buy into new issues before others.",
  );
  add(
    "protections",
    "protections.report_every_blocks",
    p.report_every_blocks > 0
      ? `Founders must post a signed update at least every ${num(p.report_every_blocks)} blocks (${blocksToWords(p.report_every_blocks)}).`
      : "Founders owe no regular updates.",
  );
  if (p.conflict_disclosure)
    add(
      "protections",
      "protections.conflict_disclosure",
      "Anyone with a conflict of interest must disclose it before a vote it touches.",
    );

  const t = c.treasury;
  add(
    "treasury",
    "treasury.signers",
    t.signers.length > 0
      ? `The treasury is a ${String(t.threshold)}-of-${String(t.signers.length)} multisig: no single person can move its funds.`
      : "There is no treasury yet. When there is, its keys and signing threshold are set by amendment.",
  );
  add(
    "treasury",
    "treasury.spend_vote_above_sats",
    `Spending more than ${num(t.spend_vote_above_sats)} sats in one decision needs a vote: ${ruleText(c.decisions.spend)}.`,
  );
  if (t.report_every_blocks > 0)
    add(
      "treasury",
      "treasury.report_every_blocks",
      `A treasury report is due at least every ${num(t.report_every_blocks)} blocks (${blocksToWords(t.report_every_blocks)}).`,
    );

  const tr = c.transfers;
  add(
    "transfers",
    "transfers.lockup_blocks",
    tr.lockup_blocks > 0
      ? `Shares cannot change hands for ${num(tr.lockup_blocks)} blocks (${blocksToWords(tr.lockup_blocks)}) after they are issued, longer if the law requires.`
      : "Shares carry no lockup beyond what the law requires.",
  );
  if (tr.rofr_blocks > 0)
    add(
      "transfers",
      "transfers.rofr_blocks",
      `Before shares go to an outsider, the company may buy them on the same terms within ${num(tr.rofr_blocks)} blocks (${blocksToWords(tr.rofr_blocks)}).`,
    );
  add(
    "transfers",
    "transfers.holders",
    tr.holders === "approved"
      ? "Only holders the company has approved (for eligibility and the law) may hold shares."
      : "Anyone the law allows may hold shares.",
  );

  const e = c.exits;
  add(
    "exits",
    "exits.drag_along_bp",
    e.drag_along_bp > 0
      ? `If owners of more than ${pct(e.drag_along_bp)} of the votes agree to sell the company, everyone sells on the same terms.`
      : "Nobody can be forced to sell their shares in a sale.",
  );
  add(
    "exits",
    "exits.tag_along",
    e.tag_along
      ? "If anyone sells a controlling stake, every other owner may sell alongside on the same terms."
      : "Owners have no right to join a sale of a controlling stake.",
  );
  add(
    "exits",
    "exits.dissolve",
    `To dissolve, ${ruleText(c.decisions.dissolve)}. Then debts are paid, then share classes by rank, then the rest pro rata.`,
  );
  // Who is paid first is the company's to honour when money is paid out; the fold never pays.
  if (c.classes.length > 1) {
    for (const [i, k] of c.classes.entries()) {
      add(
        "exits",
        `classes[${String(i)}].liquidation_rank`,
        `In a sale or dissolution, ${k.name} shares are paid ${k.liquidation_rank === 0 ? "first" : `in rank ${String(k.liquidation_rank + 1)}`}.`,
      );
    }
  }

  add(
    "decisions",
    "decisions.amend.note",
    "Every change to this charter is a vote, shown as a redline before anyone signs.",
  );

  for (const [i, cl] of c.clauses.entries()) {
    out.push({
      section: "clauses",
      path: `clauses[${String(i)}]`,
      text: `${cl.title}: ${cl.text}`,
      machine: false,
    });
  }
  return out;
}

export interface Redline {
  path: string;
  section: string;
  kind: "added" | "removed" | "changed" | "same";
  before: string | null;
  after: string | null;
}

/** Sentence-level redline between two charters. */
export function redline(before: Charter, after: Charter): Redline[] {
  const a = new Map(explain(before).map((s) => [s.path, s]));
  const b = new Map(explain(after).map((s) => [s.path, s]));
  const paths = [...new Set([...a.keys(), ...b.keys()])];
  return paths.map((path) => {
    const x = a.get(path);
    const y = b.get(path);
    const section = (y ?? x)?.section ?? "";
    if (x && y)
      return {
        path,
        section,
        kind: x.text === y.text ? "same" : "changed",
        before: x.text,
        after: y.text,
      };
    if (y) return { path, section, kind: "added", before: null, after: y.text };
    return { path, section, kind: "removed", before: x?.text ?? null, after: null };
  });
}
