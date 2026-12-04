/**
 * The block ruler: a stretch of Bitcoin's clock, from `min` to `max` blocks, with what has happened
 * on it and what is due. Calendar years are placed from the tip at ten minutes a block, rounded to a
 * day so the server and the browser draw the same marks. Positions are percentages, so the ruler
 * stretches to any width without distorting its type.
 */
import { BLOCKS_PER_DAY } from "@cohold/protocol";

export interface RulerMark {
  h: number;
  kind: "ev" | "clk" | "vote";
  label?: string;
  /** Which line its label sits on, counting up from the ruler (labels only). */
  row?: number;
}

export function Ruler({
  min,
  max,
  tip,
  marks,
  labels = false,
  now = Date.now(),
}: {
  min: number;
  max: number;
  tip: number;
  marks: RulerMark[];
  /** Print each mark's label above it (for illustrations; the venture page lists them instead). */
  labels?: boolean;
  now?: number;
}) {
  const span = Math.max(1, max - min);
  const at = (h: number) => ((Math.min(max, Math.max(min, h)) - min) / span) * 100;
  const x = (h: number) => `${at(h).toFixed(2)}%`;
  // A label near either end hangs inward, so it never runs off the ruler.
  const anchor = (h: number) => (at(h) > 85 ? "end" : at(h) < 15 ? "start" : "middle");
  const blockAt = (ms: number) =>
    Math.round((tip + (ms - now) / 600_000) / BLOCKS_PER_DAY) * BLOCKS_PER_DAY;
  const from = new Date(now + (min - tip) * 600_000).getUTCFullYear();
  const to = new Date(now + (max - tip) * 600_000).getUTCFullYear();
  const years: { y: number; h: number }[] = [];
  const months: number[] = [];
  for (let y = from; y <= to + 1; y++) {
    const h = blockAt(Date.UTC(y, 0, 1));
    if (h > min && h < max) years.push({ y, h });
    for (let m = 1; m < 12; m++) {
      const hm = blockAt(Date.UTC(y, m, 1));
      if (hm > min && hm < max && span < 12 * 52_560) months.push(hm);
    }
  }
  const rows = labels ? Math.max(1, ...marks.map((m) => (m.row ?? 0) + 1)) : 0;
  const base = labels ? 20 + rows * 20 : 30;
  return (
    <svg aria-hidden="true" focusable="false">
      <rect className="past" x="0" y={base - 8} width={x(tip)} height="16" />
      <line className="tick" x1="0" x2="100%" y1={base} y2={base} />
      {months.map((h) => (
        <line key={h} className="tick" x1={x(h)} x2={x(h)} y1={base - 4} y2={base + 4} />
      ))}
      {years.map(({ y, h }) => (
        <g key={y}>
          <line className="tick year" x1={x(h)} x2={x(h)} y1={base - 10} y2={base + 10} />
          <text className="yr" x={x(h)} y={base + 21} dx="3">
            {y}
          </text>
        </g>
      ))}
      <line className="now" x1={x(tip)} x2={x(tip)} y1={base - 14} y2={base + 12} />
      {marks.map((m) => (
        <g key={`${m.kind}-${String(m.h)}-${m.label ?? ""}`}>
          <circle className={m.kind} cx={x(m.h)} cy={base} r={m.kind === "clk" ? 4 : 4.2} />
          {labels && m.label ? (
            <>
              <line
                className="stem"
                x1={x(m.h)}
                x2={x(m.h)}
                y1={base - 8}
                y2={base - 14 - (m.row ?? 0) * 20}
              />
              <text
                className="ml"
                x={x(m.h)}
                y={base - 18 - (m.row ?? 0) * 20}
                textAnchor={anchor(m.h)}
              >
                {m.label}
              </text>
            </>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
