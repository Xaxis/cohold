"use client";

/**
 * One measure per day as bars: one ink, rounded data ends, a 2px gap, and a tooltip for the bar
 * under the pointer or focus. The figure says its total and its peak in words, and a table of the
 * same numbers sits behind a disclosure for anyone not reading the bars.
 */
import { useState } from "react";

export function Bars({
  days,
  label,
  unit,
  height = 120,
}: {
  days: { day: string; n: number }[];
  label: string;
  /** Singular noun for one count: "join", "record". */
  unit: string;
  height?: number;
}) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((a, d) => a + d.n, 0);
  const peak = days.reduce((a, d) => (d.n > a.n ? d : a), days[0] ?? { day: "", n: 0 });
  const w = 100 / Math.max(1, days.length);
  const say = (n: number) => `${String(n)} ${unit}${n === 1 ? "" : "s"}`;
  const nice = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const pick = at === null ? null : days[at];
  return (
    <figure className="bars" onMouseLeave={() => setAt(null)}>
      <figcaption>
        <span className="bars-label">{label}</span>
        <span className="bars-total">{total}</span>
        <span className="bars-sub">
          last {days.length} days{peak.n > 0 ? `, peak ${say(peak.n)} on ${nice(peak.day)}` : ""}
        </span>
      </figcaption>
      <div className="bars-plot" style={{ height }}>
        <svg
          viewBox={`0 0 100 ${String(height)}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${label}: ${say(total)} in the last ${String(days.length)} days`}
        >
          <line x1="0" x2="100" y1={height - 0.5} y2={height - 0.5} className="bars-base" />
          {days.map((d, i) => {
            const h = d.n ? Math.max(3, (d.n / max) * (height - 8)) : 0;
            return (
              <rect
                key={d.day}
                x={i * w + 0.35}
                y={height - h}
                width={Math.max(0.4, w - 0.7)}
                height={h}
                rx="0.6"
                className={`bars-bar${at === i ? " on" : ""}`}
              />
            );
          })}
        </svg>
        <div className="bars-hits">
          {days.map((d, i) => (
            <button
              key={d.day}
              type="button"
              aria-label={`${nice(d.day)}: ${say(d.n)}`}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(null)}
            />
          ))}
        </div>
        {pick ? (
          <div
            className="bars-tip"
            style={{ left: `${String(Math.min(88, Math.max(12, ((at ?? 0) + 0.5) * w)))}%` }}
            role="status"
          >
            <b>{say(pick.n)}</b>
            <span>{nice(pick.day)}</span>
          </div>
        ) : null}
      </div>
      <div className="bars-axis" aria-hidden="true">
        <span>{days[0] ? nice(days[0].day) : ""}</span>
        <span>today</span>
      </div>
      <details className="bars-table">
        <summary>As a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{unit[0]?.toUpperCase() + unit.slice(1)}s</th>
            </tr>
          </thead>
          <tbody>
            {days
              .filter((d) => d.n > 0)
              .map((d) => (
                <tr key={d.day}>
                  <td>{nice(d.day)}</td>
                  <td>{d.n}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
