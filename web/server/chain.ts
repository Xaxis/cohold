/**
 * The Bitcoin chain tip. Two public explorers are asked at once and the lower answer wins, so one
 * explorer claiming a tip that is too high cannot make new records declare a height their anchor
 * will never reach. The answer is cached for a minute. The tip only sets `height` on new records
 * and the "now" a venture is shown at: nothing a verifier relies on comes from here.
 */
import "server-only";

const SOURCES = [
  "https://mempool.space/api/blocks/tip/height",
  "https://blockstream.info/api/blocks/tip/height",
];

let cached: { height: number; at: number } | undefined;

async function ask(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) return null;
    const h = Number((await res.text()).trim());
    return Number.isSafeInteger(h) && h > 900_000 ? h : null;
  } catch {
    return null;
  }
}

export async function tipHeight(): Promise<number> {
  if (cached && Date.now() - cached.at < 60_000) return cached.height;
  const answers = (await Promise.all(SOURCES.map(ask))).filter((h): h is number => h !== null);
  if (answers.length) {
    const height = Math.min(...answers);
    cached = { height, at: Date.now() };
    return height;
  }
  if (cached) return cached.height;
  throw new Error("No explorer answered with the chain tip.");
}
