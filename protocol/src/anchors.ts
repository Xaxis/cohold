/**
 * Checking OpenTimestamps anchors against Bitcoin block headers. The header source is trusted only
 * to say which block sits at a height; each header is checked against the proof's Merkle root.
 * Pass your own node's headers to remove even that trust.
 */
import {
  type BlockHeaderSource,
  mempoolHeaderSource,
  verifiedAnchor,
} from "@orangecheck/stamp-ots";
import type { AnchorCheck } from "./bundle.ts";

export type { BlockHeaderSource };
export { mempoolHeaderSource };

/** An AnchorCheck for verifyBundle: the lowest block whose header proves the digest existed. */
export function otsAnchorCheck(headers: BlockHeaderSource = mempoolHeaderSource()): AnchorCheck {
  return async (digest, anchor) => {
    try {
      const r = await verifiedAnchor(anchor.proof, digest, headers);
      if (!r) return { height: null, note: "the proof reaches no Bitcoin block yet" };
      return {
        height: r.blockHeight,
        note: `anchored in block ${String(r.blockHeight)} (${r.blockHash})`,
      };
    } catch (e) {
      return {
        height: null,
        note: `block headers could not be read (${e instanceof Error ? e.message : "error"})`,
      };
    }
  };
}
