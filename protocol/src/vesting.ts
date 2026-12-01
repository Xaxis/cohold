/**
 * Vesting by block height. Integer arithmetic only (BigInt where products can pass 2^53), so every
 * implementation gets the same share count at the same height.
 */
import type { Height, Vesting } from "./types.ts";

export const BLOCKS_PER_DAY = 144;
export const BLOCKS_PER_WEEK = 1_008;
export const BLOCKS_PER_MONTH = 4_380; // 365 * 144 / 12
export const BLOCKS_PER_YEAR = 52_560;

export interface LotVestingFacts {
  shares: number;
  vesting: Vesting | null;
  /** Milestone id to the effective height it was resolved at. */
  resolved: ReadonlyMap<string, Height>;
  /** Height the holder's vesting stopped (their seat ended), or null. */
  stop: Height | null;
  /** Basis points of then-unvested time-based shares that vested at the stop. */
  accelerate_bp: number;
  /** At the stop, what was still unvested is cancelled (true) or keeps vesting (false: no stop). */
  cancel_at_stop: boolean;
}

export interface VestedAt {
  /** Shares outstanding at the height: issued minus cancelled and forfeited. */
  outstanding: number;
  vested: number;
  unvested: number;
  cancelled: number;
  /** Milestone shares whose deadline passed unresolved. */
  forfeited: number;
}

/** Time-based shares vested by height `e` (no stop, no milestones). */
export function timeVested(timeShares: number, v: Vesting, e: Height): number {
  if (timeShares <= 0) return 0;
  if (e < v.start + v.cliff_blocks) return 0;
  if (v.duration_blocks === 0) return e >= v.start ? timeShares : 0;
  const elapsed = e - v.start;
  const steps = Math.floor(elapsed / v.period_blocks);
  const counted = BigInt(steps) * BigInt(v.period_blocks);
  if (counted >= BigInt(v.duration_blocks)) return timeShares;
  return Number((BigInt(timeShares) * counted) / BigInt(v.duration_blocks));
}

export function vestedAt(f: LotVestingFacts, h: Height): VestedAt {
  const v = f.vesting;
  if (!v)
    return { outstanding: f.shares, vested: f.shares, unvested: 0, cancelled: 0, forfeited: 0 };
  const msTotal = v.milestones.reduce((s, m) => s + m.shares, 0);
  const timeShares = f.shares - msTotal;
  const stopped = f.stop !== null && f.stop <= h && f.cancel_at_stop;
  const e = stopped ? (f.stop as Height) : h;

  let msVested = 0;
  let forfeited = 0;
  for (const m of v.milestones) {
    const at = f.resolved.get(m.id);
    const inTime = at !== undefined && at <= e && (m.deadline === null || at <= m.deadline);
    if (inTime) msVested += m.shares;
    else if (m.deadline !== null && h > m.deadline) forfeited += m.shares;
  }

  let tVested = timeVested(timeShares, v, e);
  if (f.stop !== null && f.stop <= h && f.accelerate_bp > 0) {
    const atStop = timeVested(timeShares, v, f.stop);
    const extra = Number((BigInt(timeShares - atStop) * BigInt(f.accelerate_bp)) / 10_000n);
    tVested = Math.min(timeShares, Math.max(tVested, atStop + extra));
  }

  const vested = Math.min(f.shares - forfeited, tVested + msVested);
  if (stopped) {
    // Everything not vested at the stop is cancelled; forfeited milestone shares are part of it.
    const cancelled = f.shares - vested;
    return { outstanding: vested, vested, unvested: 0, cancelled, forfeited: 0 };
  }
  const outstanding = f.shares - forfeited;
  return { outstanding, vested, unvested: outstanding - vested, cancelled: 0, forfeited };
}

/** The next height at which this lot's vested count changes, or null if it never will. */
export function nextVestingHeight(f: LotVestingFacts, h: Height): Height | null {
  const v = f.vesting;
  if (!v) return null;
  if (f.stop !== null && f.stop <= h && f.cancel_at_stop) return null;
  const msTotal = v.milestones.reduce((s, m) => s + m.shares, 0);
  const timeShares = f.shares - msTotal;
  if (timeShares <= 0) return null;
  const end = v.start + v.duration_blocks;
  if (h >= end) return null;
  const cliff = v.start + v.cliff_blocks;
  if (h < cliff) return cliff;
  if (v.duration_blocks === 0) return null;
  const steps = Math.floor((h - v.start) / v.period_blocks) + 1;
  return Math.min(end, v.start + steps * v.period_blocks);
}

/** Plain words for a span of blocks: "about 4 years", "about 6 months", "about 2 days". */
export function blocksToWords(n: number): string {
  const plural = (x: number, unit: string) => `${String(x)} ${unit}${x === 1 ? "" : "s"}`;
  if (n === 0) return "no time";
  if (n >= BLOCKS_PER_YEAR && n % BLOCKS_PER_YEAR === 0)
    return `about ${plural(n / BLOCKS_PER_YEAR, "year")}`;
  if (n >= BLOCKS_PER_MONTH && n % BLOCKS_PER_MONTH === 0)
    return `about ${plural(n / BLOCKS_PER_MONTH, "month")}`;
  if (n >= BLOCKS_PER_YEAR)
    return `about ${String(Math.round((n / BLOCKS_PER_YEAR) * 10) / 10)} years`;
  if (n >= BLOCKS_PER_MONTH) return `about ${plural(Math.round(n / BLOCKS_PER_MONTH), "month")}`;
  if (n >= BLOCKS_PER_WEEK && n % BLOCKS_PER_WEEK === 0)
    return `about ${plural(n / BLOCKS_PER_WEEK, "week")}`;
  if (n >= BLOCKS_PER_DAY) return `about ${plural(Math.round(n / BLOCKS_PER_DAY), "day")}`;
  const hours = Math.round(n / 6);
  return hours >= 1 ? `about ${plural(hours, "hour")}` : `about ${plural(n * 10, "minute")}`;
}
