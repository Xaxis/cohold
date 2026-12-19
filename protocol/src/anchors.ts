/**
 * Checking OpenTimestamps anchors against Bitcoin block headers. Each header is checked against
 * the proof's Merkle root, and against its own proof of work: its hash must meet the target in its
 * `bits`, and that target must be at least as hard as `MIN_DIFFICULTY`. So a header source that
 * lies has to mine a real block to forge an anchor.
 *
 * Proof of work does not say which height a header sits at: a lying source could answer a
 * question about one height with a real header from another, and shift an anchor in time. So by
 * default two independent explorers must return the same header for a height. A source can still
 * refuse to answer, which leaves an anchor unconfirmed but never forges or moves one. Pass your
 * own node's headers to remove the explorers altogether.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import {
  type BlockHeaderSource,
  base64Decode,
  bitcoinAnchors,
  hexDecode,
  mempoolHeaderSource,
  parseProof,
  verifiedAnchor,
} from "@orangecheck/stamp-ots";
import type { AnchorCheck } from "./bundle.ts";

export type { BlockHeaderSource };

/**
 * The easiest target a header may claim. Mainnet difficulty was 1.27 * 10^14 at block 900,000
 * (2025) and has not fallen by more than about a quarter in any adjustment period. A floor of
 * 5 * 10^13 leaves room for a 60% fall while making one forged header cost about 40% of a real
 * block's work, on top of both default explorers agreeing on it (`agreeingHeaders`). Headers are
 * not checked against their neighbours or the best chain: run your own node for that.
 */
export const MIN_DIFFICULTY = 5n * 10n ** 13n;
const DIFF1 = 0xffffn << 208n;

/** The target a header's compact `bits` encode. */
export function targetOf(bits: number): bigint {
  const exp = bits >>> 24;
  const mant = BigInt(bits & 0x007fffff);
  if (bits & 0x00800000) return 0n;
  return exp <= 3 ? mant >> (8n * BigInt(3 - exp)) : mant << (8n * BigInt(exp - 3));
}

/** Why an 80-byte header fails its proof of work, or null if it passes. */
export function powProblem(header: Uint8Array): string | null {
  if (header.length !== 80) return "a block header is 80 bytes";
  const bits = new DataView(header.buffer, header.byteOffset, 80).getUint32(72, true);
  const target = targetOf(bits);
  if (target === 0n) return "the header's target is zero";
  if (target > DIFF1 / MIN_DIFFICULTY) return "the header claims too easy a target for mainnet";
  const hash = sha256(sha256(header));
  let n = 0n;
  for (let i = 31; i >= 0; i--) n = (n << 8n) | BigInt(hash[i] as number);
  if (n > target) return "the header's hash does not meet its target";
  return null;
}

/** Wraps a header source so that every header it returns must carry real proof of work. */
export function provenHeaders(source: BlockHeaderSource): BlockHeaderSource {
  return {
    async getHeaderAt(height) {
      const h = await source.getHeaderAt(height);
      if (h === null) return null;
      const problem = powProblem(h);
      if (problem) throw new Error(`block ${String(height)}: ${problem}`);
      return h;
    },
  };
}

/**
 * Headers that every source agrees on. If any source has no block at that height yet, the answer
 * is "not yet"; if two sources return different headers, the lookup fails rather than pick one.
 */
export function agreeingHeaders(sources: BlockHeaderSource[]): BlockHeaderSource {
  return {
    async getHeaderAt(height) {
      const all = await Promise.all(sources.map((s) => s.getHeaderAt(height)));
      if (all.some((h) => h === null)) return null;
      const [first, ...rest] = all as Uint8Array[];
      if (!first) return null;
      const same = (a: Uint8Array, b: Uint8Array) =>
        a.length === b.length && a.every((x, i) => x === b[i]);
      if (rest.some((h) => !same(h, first)))
        throw new Error(`block ${String(height)}: the header sources disagree`);
      return first;
    },
  };
}

/** Two independent Esplora explorers. Their operators would both have to lie, and mine. */
export const DEFAULT_HEADER_APIS = ["https://mempool.space/api", "https://blockstream.info/api"];

/**
 * Headers checked for proof of work, from `baseUrl` alone when given (your own Esplora or node
 * bridge), otherwise from both default explorers, which must agree.
 */
export function checkedHeaderSource(opts: { baseUrl?: string; timeoutMs?: number } = {}) {
  const apis = opts.baseUrl ? [opts.baseUrl] : DEFAULT_HEADER_APIS;
  return provenHeaders(
    agreeingHeaders(apis.map((baseUrl) => mempoolHeaderSource({ ...opts, baseUrl }))),
  );
}

/** @deprecated Unchecked headers; use checkedHeaderSource. Kept for callers that wrap it. */
export { mempoolHeaderSource };

/** An AnchorCheck for verifyBundle: the lowest block whose header proves the digest existed. */
/**
 * Why a proof reached no block. Waiting, not a failure: it has only calendar commitments, or the
 * block it names isn't in the headers yet. A failure: it doesn't parse, or the header of a block it
 * names is there and doesn't match it (forged, or made for other bytes).
 */
async function unresolved(
  proof: string,
  digest: string,
  headers: BlockHeaderSource,
): Promise<{ height: null; note: string; failed?: true }> {
  let named: number[];
  try {
    named = bitcoinAnchors(parseProof(base64Decode(proof), hexDecode(digest))).map(
      (a) => a.blockHeight,
    );
  } catch {
    return {
      height: null,
      note: "the proof doesn't parse as an OpenTimestamps proof",
      failed: true,
    };
  }
  if (named.length === 0) return { height: null, note: "the proof reaches no Bitcoin block yet" };
  for (const h of named) {
    if (await headers.getHeaderAt(h))
      return {
        height: null,
        note: `the proof names block ${String(h)}, whose header doesn't match it`,
        failed: true,
      };
  }
  return {
    height: null,
    note: `the proof names block ${named.join(", ")}, not in the headers yet`,
  };
}

export function otsAnchorCheck(headers: BlockHeaderSource = checkedHeaderSource()): AnchorCheck {
  const proven = provenHeaders(headers);
  return async (digest, anchor) => {
    try {
      const r = await verifiedAnchor(anchor.proof, digest, proven);
      if (!r) return await unresolved(anchor.proof, digest, proven);
      return {
        height: r.blockHeight,
        note: `anchored in block ${String(r.blockHeight)} (${r.blockHash})`,
      };
    } catch (e) {
      return {
        height: null,
        note: `block headers could not be read or checked (${e instanceof Error ? e.message : "error"})`,
        failed: true,
      };
    }
  };
}
