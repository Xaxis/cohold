/** Small formatting helpers shared by pages. */
import { BLOCKS_PER_DAY, blocksToWords } from "@cohold/protocol";

export const fmt = (n: number) => n.toLocaleString("en-US");

export function pctOf(part: number, whole: number, digits = 1): string {
  if (whole <= 0) return "0%";
  const p = (part / whole) * 100;
  return `${p.toFixed(p > 0 && p < 1 ? 2 : digits).replace(/\.0+$/, "")}%`;
}

/** "in about 3 months (block 931,200)" or "about 2 days ago (block …)". */
export function whenBlock(h: number, tip: number): string {
  const d = h - tip;
  if (d === 0) return `now (block ${fmt(h)})`;
  const words = blocksToWords(Math.abs(d));
  return d > 0 ? `in ${words} (block ${fmt(h)})` : `${words} ago (block ${fmt(h)})`;
}

/**
 * A rough calendar date for a block height, from the tip and ten-minute blocks. In UTC, so the
 * server's render and the browser's agree whatever the reader's timezone.
 */
export function dateOfBlock(h: number, tip: number, now = Date.now()): string {
  const ms = now + (h - tip) * 600_000;
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Dec 14, 09:30 AM UTC": a moment, the same on the server and in any reader's browser. */
export const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });

export const short = (s: string, n = 8) =>
  s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s;

export const DAY = BLOCKS_PER_DAY;
