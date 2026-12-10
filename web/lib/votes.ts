/**
 * A decision rule and a vote's count, each on a hundred votes: the arithmetic behind the dots the
 * pages draw (components/RuleGlyph.tsx). Pure, so it is tested on its own.
 */
import type { DecisionRule } from "@cohold/protocol";

/** At the smallest turnout the rule allows: how many of 100 votes take part, and how many say yes. */
export function ruleCounts(rule: DecisionRule): { cast: number; yes: number } {
  if (rule.by === "founders") return { cast: 100, yes: 100 };
  const cast = rule.quorum_bp > 0 ? Math.ceil(rule.quorum_bp / 100) : 100;
  // "More than" the threshold: the next whole vote past it.
  const yes = Math.min(cast, Math.floor((cast * rule.threshold_bp) / 10_000) + 1);
  return { cast, yes };
}

export function ruleWords(rule: DecisionRule): string {
  if (rule.by === "founders") return "Every seated founder must agree.";
  const { cast, yes } = ruleCounts(rule);
  const turnout =
    rule.quorum_bp > 0
      ? `at least ${String(cast)} of every 100 votes take part`
      : "however many votes take part";
  return `With the fewest allowed, ${turnout} and ${String(yes)} of them say yes${rule.founder_consent ? ", and every founder agrees" : ""}.`;
}

export interface TallyCounts {
  yes: number;
  no: number;
  abstain: number;
  total: number;
}

/** Whole dots out of 100 for each part, largest remainders first, so a part above zero shows. */
export function dots(parts: number[], total: number): number[] {
  if (total <= 0) return parts.map(() => 0);
  const raw = parts.map((p) => (p / total) * 100);
  const out = raw.map((r, i) => ((parts[i] ?? 0) > 0 ? Math.max(1, Math.floor(r)) : 0));
  let left =
    Math.min(100, Math.round(raw.reduce((a, b) => a + b, 0))) - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((x, y) => y.f - x.f);
  for (const { i } of order) {
    if (left <= 0) break;
    if ((parts[i] ?? 0) > 0) {
      out[i] = (out[i] ?? 0) + 1;
      left--;
    }
  }
  return out;
}
