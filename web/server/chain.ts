/**
 * The Bitcoin chain tip. Two public explorers are asked in turn; the answer is cached for a minute.
 * The tip only sets `height` on new records and the "now" a venture is shown at: nothing a
 * verifier relies on comes from here.
 */
import "server-only";

const SOURCES = [
  "https://mempool.space/api/blocks/tip/height",
  "https://blockstream.info/api/blocks/tip/height",
];

let cached: { height: number; at: number } | undefined;

export async function tipHeight(): Promise<number> {
  if (cached && Date.now() - cached.at < 60_000) return cached.height;
  for (const url of SOURCES) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
      if (!res.ok) continue;
      const h = Number((await res.text()).trim());
      if (Number.isSafeInteger(h) && h > 900_000) {
        cached = { height: h, at: Date.now() };
        return h;
      }
    } catch {
      // Try the next explorer.
    }
  }
  if (cached) return cached.height;
  throw new Error("No explorer answered with the chain tip.");
}
