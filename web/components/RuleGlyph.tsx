/**
 * A decision rule drawn as a hundred votes. The ring of the hundred that must at least take part is
 * outlined; the ones that must say yes, at that smallest turnout, are filled. "More than two thirds
 * of the votes cast, at least half taking part" becomes: of every hundred votes, fifty take part and
 * thirty-four say yes. A rule the founders decide alone is drawn as their seats instead.
 */
import type { DecisionRule } from "@cohold/protocol";
import { dots, ruleCounts, ruleWords, type TallyCounts } from "@/lib/votes";

export function RuleGlyph({ rule, size = 120 }: { rule: DecisionRule; size?: number }) {
  const label = ruleWords(rule);
  if (rule.by === "founders")
    return (
      <svg
        className="glyph"
        width={size}
        height={size / 3}
        viewBox="0 0 90 30"
        role="img"
        aria-label={label}
      >
        {[15, 45, 75].map((x) => (
          <g key={x}>
            <circle cx={x} cy="15" r="11" className="g-yes" />
            <path d={`M${x - 5} 15l3.5 3.5L${x + 5.5} 10.5`} className="g-tick" />
          </g>
        ))}
      </svg>
    );
  const { cast, yes } = ruleCounts(rule);
  const cells = Array.from({ length: 100 }, (_, i) => i);
  // Filled from the top-left, row by row: yes first, then the rest of the turnout.
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={label}
    >
      {cells.map((i) => {
        const x = 5 + (i % 10) * 10;
        const y = 5 + Math.floor(i / 10) * 10;
        const kind = i < yes ? "g-yes" : i < cast ? "g-cast" : "g-out";
        return <circle key={i} cx={x} cy={y} r={kind === "g-out" ? 1.6 : 3.6} className={kind} />;
      })}
    </svg>
  );
}

/**
 * A vote's count on the same hundred dots as its rule: filled for yes, red for no, ringed for an
 * abstention, faint for votes not cast. Set beside the RuleGlyph, the two read as rule and result.
 */
export function TallyGlyph({ t, size = 120 }: { t: TallyCounts; size?: number }) {
  const [yes = 0, no = 0, abstain = 0] = dots([t.yes, t.no, t.abstain], t.total);
  const pc = (n: number) => (t.total ? Math.round((n / t.total) * 100) : 0);
  const label = `Of every 100 votes: ${String(pc(t.yes))} yes, ${String(pc(t.no))} no, ${String(pc(t.abstain))} abstained.`;
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={label}
    >
      {Array.from({ length: 100 }, (_, i) => {
        const x = 5 + (i % 10) * 10;
        const y = 5 + Math.floor(i / 10) * 10;
        const kind =
          i < yes ? "g-yes" : i < yes + no ? "g-no" : i < yes + no + abstain ? "g-cast" : "g-out";
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid of a hundred
        return <circle key={i} cx={x} cy={y} r={kind === "g-out" ? 1.6 : 3.6} className={kind} />;
      })}
    </svg>
  );
}
