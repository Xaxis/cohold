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
import { OwnershipRing } from "@/components/OwnershipRing";
import { Ruler } from "@/components/Ruler";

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
  const total = owners.reduce((n, o) => n + o.shares, 0);
  const vestedAll = owners.reduce((n, o) => n + o.vested, 0);
  const past = MOMENTS.filter((m) => since >= m.at);
  const moment = past[past.length - 1];
  const next = MOMENTS.find((m) => since < m.at);
  const termIdx = since < 0 ? -1 : since < TERM ? 0 : 1;
  const termUsed = since < 0 ? 0 : ((since % TERM) / TERM) * 100;

  return (
    <div className="tm" ref={box}>
      <div className="tm-stage">
        <OwnershipRing
          owners={owners.map((o) => ({
            key: o.key,
            shares: o.shares,
            vested: o.vested,
            tone: o.tone,
          }))}
          size={248}
        >
          <span className="tm-mid-n num">{since < 0 ? "0" : fmt(vestedAll)}</span>
          <span className="tm-mid-l">shares vested</span>
          <span className="tm-mid-s num">of {fmt(since < 0 ? 0 : total)}</span>
        </OwnershipRing>
        <div className="tm-side">
          <div className="tm-clock">
            <span className="tm-block num">block {fmt(h)}</span>
            <span className="tm-date">
              {monthOf(h, tip, now)}
              {since >= 0
                ? ` · ${since < BLOCKS_PER_MONTH ? "just formed" : `${age(since)} in`}`
                : " · before formation"}
            </span>
          </div>
          <ul className="tm-owners plain">
            {OWNERS.map((o, i) => {
              const live = owners.find((x) => x.key === o.key);
              return (
                <li key={o.key} className={`o${String(i)}${live ? "" : " off"}`}>
                  <span className="sw" aria-hidden="true" />
                  <span className="nm">
                    {o.name} <small>{o.role}</small>
                  </span>
                  <span className="bar-v" aria-hidden="true">
                    <i style={{ width: `${live ? (live.vested / o.shares) * 100 : 0}%` }} />
                  </span>
                  <span className="vv num">
                    {live ? `${fmt(live.vested)} / ${fmt(o.shares)}` : "not yet issued"}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="tm-seats">
            <span className="label">Founders&apos; seats</span>
            <div className="tm-terms" aria-hidden="true">
              {[0, 1].map((t) => (
                <span
                  key={t}
                  className={`tm-term${termIdx === t ? " on" : termIdx > t ? " done" : ""}`}
                >
                  <i
                    style={{ width: termIdx === t ? `${termUsed}%` : termIdx > t ? "100%" : "0%" }}
                  />
                  <b />
                </span>
              ))}
            </div>
            <span className="small muted">
              Term {termIdx < 1 ? 1 : 2} of 2 shown · the hatched end is the window for a renewal
              vote
            </span>
          </div>
        </div>
      </div>
      <p className="tm-moment" aria-live="off">
        {since < 0 ? "Before formation: nothing is signed, nothing exists." : moment?.text}
        {next ? (
          <span className="tm-next">
            Next: {next.short.toLowerCase()} in about{" "}
            {Math.max(1, Math.round((next.at - since) / BLOCKS_PER_MONTH))} months
          </span>
        ) : null}
      </p>
      <div className="tm-controls">
        <button
          type="button"
          className="btn small primary tm-play"
          onClick={() => (playing ? stop() : play(h >= max - BLOCKS_PER_MONTH ? formed : h))}
        >
          {playing ? "Pause" : "Play four years"}
        </button>
        <div className="ruler tm-ruler">
          <Ruler
            min={min}
            max={max}
            tip={tip}
            now={now}
            labels
            marks={MOMENTS.map((m, i) => ({
              h: formed + m.at,
              kind: m.kind,
              label: m.short,
              row: i % 2,
            }))}
          />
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
    </div>
  );
}
