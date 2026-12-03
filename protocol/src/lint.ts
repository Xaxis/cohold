/**
 * Charter lint: clauses that are dangerous, contradictory or unusual, computed against the actual
 * cap table when one is given. A finding never blocks signing on its own; "danger" findings are
 * shown at the point of signing so nobody signs one without reading it.
 */
import { DECISION_NAMES, pct } from "./explain.ts";
import type { Charter, DecisionKey, DecisionRule, Height, Issuance } from "./types.ts";
import { BLOCKS_PER_YEAR, blocksToWords, timeVested } from "./vesting.ts";

export interface Finding {
  level: "danger" | "warn" | "info";
  /** Stable code for tests and docs. */
  code: string;
  path: string;
  text: string;
}

export interface LintContext {
  /** Voting weight per seated founder, and the total, at the height being checked. */
  founderVotes: number;
  totalVotes: number;
  founders: number;
  holders: number;
}

/** The share of all votes that can force or block a vote under this rule, in bp of all votes. */
function blockingShare(rule: DecisionRule): number | null {
  if (rule.by === "founders") return null;
  return rule.threshold_bp;
}

export function lint(c: Charter, ctx?: LintContext): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding["level"], code: string, path: string, text: string) =>
    out.push({ level, code, path, text });
  const d = c.decisions;

  if (!c.witness) {
    add(
      "danger",
      "no_witness",
      "witness",
      "No witness publishes this venture's records, so a ballot or entry signed and anchored in private can be shown later and undo a resolved vote or take an entry's place in the register.",
    );
  }

  // The amendment rule bounds every other protection.
  if (d.amend.by === "vote") {
    for (const k of Object.keys(d) as DecisionKey[]) {
      const r = d[k];
      if (k === "amend" || r.by !== "vote") continue;
      if (
        r.threshold_bp > d.amend.threshold_bp ||
        (r.founder_consent && !d.amend.founder_consent)
      ) {
        add(
          "warn",
          "amend_weaker",
          `decisions.${k}`,
          `${cap(DECISION_NAMES[k])} needs more than ${pct(r.threshold_bp)}${r.founder_consent ? " with founder consent" : ""}, but the charter can be amended with more than ${pct(d.amend.threshold_bp)}${d.amend.founder_consent ? " with founder consent" : ""}. Anyone who can amend can lower this rule first.`,
        );
      }
    }
  } else {
    add(
      "danger",
      "amend_by_founders",
      "decisions.amend",
      "The founders alone can change this charter, so every owner protection in it is at their discretion.",
    );
  }

  if (d.founder_remove.by === "founders" || d.founder_remove_cause.by === "founders") {
    add(
      "danger",
      "founders_judge_themselves",
      "decisions.founder_remove",
      "Founders decide their own removal. Owners have no way to replace them.",
    );
  }
  for (const k of ["founder_remove", "founder_remove_cause"] as const) {
    const r = d[k];
    if (r.by === "vote" && r.founder_consent) {
      add(
        "danger",
        "removal_needs_consent",
        `decisions.${k}`,
        `${cap(DECISION_NAMES[k])} needs every founder's consent, including the founder being removed.`,
      );
    }
  }
  if (d.founder_renew.by === "founders") {
    add(
      "danger",
      "self_renewal",
      "decisions.founder_renew",
      "Founders renew their own terms, so the term limit does not bind them.",
    );
  }
  if (
    d.founder_remove.by === "vote" &&
    d.founder_remove_cause.by === "vote" &&
    d.founder_remove_cause.threshold_bp > d.founder_remove.threshold_bp
  ) {
    add(
      "warn",
      "cause_harder",
      "decisions.founder_remove_cause",
      "Removing a founder for cause is harder than removing one without cause. It is usually the other way round.",
    );
  }

  for (const k of Object.keys(d) as DecisionKey[]) {
    const r = d[k];
    if (r.by !== "vote") continue;
    if (r.threshold_bp < 5000)
      add(
        "warn",
        "minority_rule",
        `decisions.${k}`,
        `${cap(DECISION_NAMES[k])} can pass with half or less of the votes cast.`,
      );
    if (r.quorum_bp === 0 && ["issue", "amend", "sale", "dissolve", "founder_remove"].includes(k)) {
      add(
        "warn",
        "no_quorum",
        `decisions.${k}`,
        `${cap(DECISION_NAMES[k])} has no quorum: a handful of votes can decide it.`,
      );
    }
  }

  for (const [i, k] of c.classes.entries()) {
    if (k.votes_per_share > 1 && !k.sunset) {
      add(
        "danger",
        "supervote_forever",
        `classes[${String(i)}].sunset`,
        `${k.name} shares carry ${String(k.votes_per_share)} votes each with no end date. Super-voting should sunset.`,
      );
    }
    if (k.sunset && k.sunset.after_blocks > 10 * BLOCKS_PER_YEAR) {
      add(
        "warn",
        "supervote_long",
        `classes[${String(i)}].sunset`,
        `${k.name}'s extra votes last ${blocksToWords(k.sunset.after_blocks)}.`,
      );
    }
    if (k.authorized === 0)
      add(
        "info",
        "class_empty",
        `classes[${String(i)}].authorized`,
        `${k.name} authorizes no shares.`,
      );
  }

  if (c.founders.term_blocks > 5 * BLOCKS_PER_YEAR) {
    add(
      "warn",
      "long_term",
      "founders.term_blocks",
      `Founder terms run ${blocksToWords(c.founders.term_blocks)}. Long terms weaken renewal as a check.`,
    );
  }
  if (c.founders.renewal_window_blocks < 1008) {
    add(
      "warn",
      "short_window",
      "founders.renewal_window_blocks",
      "The renewal window is shorter than a week, leaving little time to vote.",
    );
  }
  if (c.voting.min_period_blocks < 144) {
    add(
      "warn",
      "short_votes",
      "voting.min_period_blocks",
      `Votes can close after ${blocksToWords(c.voting.min_period_blocks)}. Owners may miss them, and a ballot needs a block to anchor it before the close.`,
    );
  }
  if (c.protections.report_every_blocks === 0)
    add(
      "warn",
      "no_reports",
      "protections.report_every_blocks",
      "Founders owe owners no regular updates.",
    );
  if (!c.protections.preemptive_rights)
    add(
      "info",
      "no_preemption",
      "protections.preemptive_rights",
      "Owners can be diluted by new issues without a chance to buy in first.",
    );
  if (c.treasury.signers.length === 1)
    add("warn", "single_signer", "treasury.signers", "One key controls the treasury.");
  if (c.treasury.signers.length > 1 && c.treasury.threshold === 1)
    add(
      "warn",
      "any_signer",
      "treasury.threshold",
      "Any one treasury signer can move the funds alone.",
    );
  if (d.issue.by === "founders")
    add(
      "info",
      "founders_issue",
      "decisions.issue",
      "Founders can issue new shares without a holder vote. Fine before outside owners join; risky after.",
    );
  if (c.exits.drag_along_bp > 0 && c.exits.drag_along_bp < 5000)
    add("warn", "weak_drag", "exits.drag_along_bp", "A minority can force everyone to sell.");

  if (ctx && ctx.totalVotes > 0) {
    const share = Number((BigInt(ctx.founderVotes) * 10_000n) / BigInt(ctx.totalVotes));
    const rm = blockingShare(d.founder_remove);
    if (rm !== null && share >= 10_000 - rm && ctx.holders > ctx.founders) {
      add(
        "danger",
        "entrenched",
        "decisions.founder_remove",
        `Founders hold ${pct(share)} of the votes. Removing one needs more than ${pct(rm)} yes, so owners cannot remove a founder without founders' own votes.`,
      );
    }
    const am = blockingShare(d.amend);
    if (am !== null && share > am && ctx.holders > ctx.founders) {
      add(
        "warn",
        "founders_amend",
        "decisions.amend",
        `Founders hold ${pct(share)} of the votes, enough to amend this charter on their own.`,
      );
    }
  }
  return out;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** How far back a vesting start may lie before it is worth pointing out: about a week. */
const BACKDATE_GRACE = 1008;

/**
 * Grants whose vesting starts well before the record that issues them, so shares are vested the
 * day it is signed. That can be fair (credit for work already done), so it is a warning: everyone
 * signing should see how many shares it hands over at once.
 */
export function lintGrants(issuances: Issuance[], height: Height): Finding[] {
  const out: Finding[] = [];
  for (const [i, g] of issuances.entries()) {
    const v = g.vesting;
    if (!v || v.start >= height - BACKDATE_GRACE) continue;
    const timeShares = g.shares - v.milestones.reduce((n, m) => n + m.shares, 0);
    const now = timeVested(timeShares, v, height);
    out.push({
      level: "warn",
      code: "vesting_backdated",
      path: `issuances[${String(i)}].vesting.start`,
      text: `${g.name || "This holder"}'s vesting starts ${blocksToWords(height - v.start)} before this record, so ${now.toLocaleString("en-US")} of ${g.shares.toLocaleString("en-US")} shares are vested the day it is signed.`,
    });
  }
  return out;
}
