"use client";

/**
 * Four years of a young venture on Bitcoin's clock, to drag through. The vesting is the protocol's
 * own (timeVested over the default schedule), so what the ring shows at each block is what the
 * register would. It plays once when it scrolls into view, unless the reader prefers less motion.
 */
import {
  BLOCKS_PER_MONTH,
  BLOCKS_PER_WEEK,
  BLOCKS_PER_YEAR,
  defaultVesting,
  timeVested,
} from "@cohold/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmt } from "@/components/format";

const TERM = 2 * BLOCKS_PER_YEAR;
const WINDOW = 4 * BLOCKS_PER_WEEK;
const HIRE = Math.round(1.5 * BLOCKS_PER_YEAR);

interface Moment {
  at: number;
  short: string;
  text: string;
  kind: "ev" | "clk" | "vote";
}

const MOMENTS: Moment[] = [
  {
    at: 0,
    short: "Formed",
    kind: "ev",
    text: "Ada and Ben sign the charter. Their shares exist from this block, but none has vested.",
  },
  {
    at: BLOCKS_PER_YEAR,
    short: "Cliff",
    kind: "clk",
    text: "The cliff: a quarter of each founder's shares vest at once, then a little more every month.",
  },
  {
    at: HIRE,
    short: "Cy joins",
    kind: "vote",
    text: "Owners vote to issue 1,000,000 shares to Cy, a first hire, on the same four-year schedule.",
  },
  {
    at: TERM - WINDOW,
    short: "Renewal vote",
    kind: "vote",
    text: "The founders' terms are nearly up. Owners vote on each seat; without a yes, it lapses.",
  },
  {
    at: TERM,
    short: "Renewed",
    kind: "ev",
    text: "Both seats renewed for another two years. Nothing about this needed anyone's say-so but the owners'.",
  },
  {
    at: 4 * BLOCKS_PER_YEAR,
    short: "Fully vested",
    kind: "clk",
    text: "Ada and Ben are fully vested. Cy keeps vesting on Cy's own clock.",
  },
];

/**
 * Where each moment's label sits on its tick, so the two a month apart read side by side; "key"
 * marks the three still labelled on a phone, where all six don't fit.
 */
const ALIGN = ["start key", "key", "", "end low", "start", "end key"];

const OWNERS = [
  { key: "ada", name: "Ada", role: "founder", shares: 6_000_000, from: 0 },
  { key: "ben", name: "Ben", role: "founder", shares: 4_000_000, from: 0 },
  { key: "cy", name: "Cy", role: "first hire", shares: 1_000_000, from: HIRE },
];

const monthOf = (h: number, tip: number, now: number) =>
  new Date(now + (h - tip) * 600_000).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** "2 years, 4 months": how long a venture has run, in words that read at a glance. */
function age(blocks: number): string {
  const years = Math.floor(blocks / BLOCKS_PER_YEAR);
  const months = Math.floor((blocks % BLOCKS_PER_YEAR) / BLOCKS_PER_MONTH);
  const y = years ? `${String(years)} year${years === 1 ? "" : "s"}` : "";
  const m = months ? `${String(months)} month${months === 1 ? "" : "s"}` : "";
  return [y, m].filter(Boolean).join(", ") || "under a month";
}

export function TimeMachine({ tip, now }: { tip: number; now: number }) {
  const formed = tip - 30 * 144;
  const min = formed - 2 * BLOCKS_PER_MONTH;
  const max = formed + 4 * BLOCKS_PER_YEAR + 3 * BLOCKS_PER_MONTH;
  const [h, setH] = useState(formed + Math.round(1.7 * BLOCKS_PER_YEAR));
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
  }, []);
  const play = useCallback(
    (from?: number) => {
      cancelAnimationFrame(raf.current);
      const start = performance.now();
      const a = from ?? formed;
      const b = max;
      const ms = 9000;
      setPlaying(true);
      const step = (t: number) => {
        const p = Math.min(1, (t - start) / ms);
        const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
        setH(Math.round(a + (b - a) * eased));
        if (p < 1) raf.current = requestAnimationFrame(step);
        else setPlaying(false);
      };
      raf.current = requestAnimationFrame(step);
    },
    [formed, max],
  );

  // Play once, the first time it comes into view.
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        io.disconnect();
        play(formed);
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, [play, formed]);

  const since = h - formed;
  const owners = OWNERS.filter((o) => since >= o.from).map((o, i) => {
    const vested = timeVested(o.shares, defaultVesting(formed + o.from), h);
    return { ...o, tone: i, vested };
  });
  const past = MOMENTS.filter((m) => since >= m.at);
  const moment = past[past.length - 1];
  const next = MOMENTS.find((m) => since < m.at);
  const termIdx = since < 0 ? -1 : since < TERM ? 0 : 1;
  const termUsed = since < 0 ? 0 : ((since % TERM) / TERM) * 100;

  const span = max - min;
  const at = (x: number) => ((x - min) / span) * 100;
  const cells = Math.round(span / BLOCKS_PER_MONTH);
  const most = Math.max(...OWNERS.map((o) => o.shares));
  const win = (WINDOW / TERM) * 100;

  return (
    <div className="bc" ref={box}>
      <div className="bc-read">
        <div className="bc-height">
          <span className="label">Block height</span>
          <span className="bc-block num">{fmt(h)}</span>
        </div>
        <div className="bc-when">
          <span className="label">{monthOf(h, tip, now)}</span>
          <span>
            {since < 0
              ? "Before formation"
              : since < BLOCKS_PER_MONTH
                ? "Just formed"
                : `${age(since)} in`}
          </span>
        </div>
        <button
          type="button"
          className="btn primary bc-play"
          onClick={() => (playing ? stop() : play(h >= max - BLOCKS_PER_MONTH ? formed : h))}
        >
          {playing ? "Pause" : "Play four years"}
        </button>
      </div>
      <ul className="bc-rows plain">
        {OWNERS.map((o, i) => {
          const live = owners.find((x) => x.key === o.key);
          return (
            <li key={o.key} className={`o${String(i)}${live ? "" : " off"}`}>
              <span className="nm">
                {o.name} <small>{o.role}</small>
              </span>
              <span className="bc-bar" aria-hidden="true">
                <span style={{ width: `${(o.shares / most) * 100}%` }}>
                  <i style={{ width: `${live ? (live.vested / o.shares) * 100 : 0}%` }} />
                </span>
              </span>
              <span className="vv num">
                {live ? `${fmt(live.vested)} of ${fmt(o.shares)}` : "not issued yet"}
              </span>
            </li>
          );
        })}
        <li className="bc-seat">
          <span className="nm">
            Seats <small>founders</small>
          </span>
          <span className="bc-terms" aria-hidden="true">
            {[0, 1].map((t) => (
              <span
                key={t}
                className={`bc-term${termIdx === t ? " on" : termIdx > t ? " done" : ""}`}
                style={{ "--win": `${String(win)}%` } as React.CSSProperties}
              >
                <i
                  style={{ width: termIdx === t ? `${termUsed}%` : termIdx > t ? "100%" : "0%" }}
                />
              </span>
            ))}
          </span>
          <span className="vv">
            {termIdx < 0 ? "not seated yet" : `term ${String(termIdx + 1)} of 2`}
          </span>
        </li>
      </ul>
      <p className="bc-moment">
        {since < 0 ? "Before formation: nothing is signed, nothing exists." : moment?.text}
        {next ? (
          <span className="bc-next">
            Next, {next.short.toLowerCase()}: in about{" "}
            {Math.max(1, Math.round((next.at - since) / BLOCKS_PER_MONTH))} months
          </span>
        ) : null}
      </p>
      <div className="bc-track">
        <div className="bc-cells" aria-hidden="true">
          {Array.from({ length: cells }, (_, i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: one cell per month, fixed
              key={i}
              className={min + i * BLOCKS_PER_MONTH <= h ? "past" : undefined}
            />
          ))}
        </div>
        <ol className="bc-marks plain" aria-hidden="true">
          {MOMENTS.map((m, i) => (
            <li
              key={m.short}
              className={`${m.kind}${since >= m.at ? " past" : ""}${ALIGN[i] ? ` ${ALIGN[i]}` : ""}`}
              style={{ left: `${at(formed + m.at)}%` }}
            >
              <span>{m.short}</span>
            </li>
          ))}
        </ol>
        <input
          type="range"
          min={min}
          max={max}
          step={144}
          value={h}
          onChange={(e) => {
            stop();
            setH(Number(e.target.value));
          }}
          aria-label="Block height"
          aria-valuetext={`block ${fmt(h)}, ${monthOf(h, tip, now)}`}
        />
      </div>
    </div>
  );
}
