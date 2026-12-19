/**
 * Signatures and bundles. A signature on a record is an OC Stamp envelope over the record's
 * canonical bytes (mime application/vnd.cohold.record+json). A bundle is everything a verifier
 * needs for one venture: every record, every stamp, and an OpenTimestamps proof for each
 * signature digest. Checking anchors needs block headers, so it is a callback the caller supplies;
 * everything else here is pure.
 */
import { canonicalSignature, decodeAddress, verifySignature } from "@orangecheck/bip322";
import { type StampEnvelope, stamp, verify as verifyStamp } from "@orangecheck/stamp-core";
import { canonicalJson, sha256Hex } from "./canonical.ts";
import type { SignedRecord } from "./fold.ts";
import { ParseError, parseBody } from "./parse.ts";
import { RECORD_MIME, recordBytes, recordId, signatureDigest } from "./records.ts";
import type { Address, Height, RecordBody, RecordId } from "./types.ts";

export type { StampEnvelope };

export interface Signer {
  address: Address;
  /** BIP-322 signature (base64) over the message, by `address`. */
  signMessage(message: string): Promise<string>;
}

/** Signs a record body: an OC Stamp over its canonical bytes. */
export async function signRecord(
  body: RecordBody,
  signer: Signer,
  signedAt: Date | string,
): Promise<StampEnvelope> {
  return stamp({
    content: recordBytes(body),
    mime: RECORD_MIME,
    ref: null,
    signer: { address: signer.address, signMessage: (m) => signer.signMessage(m) },
    signedAt,
  });
}

/**
 * The exact text a signer is asked to approve, and that their wallet signs the id of. Shown in
 * full before every signature: no blind signing.
 */
export function stampMessage(
  body: RecordBody,
  address: Address,
  signedAt: string,
): { message: string; id: string } {
  const bytes = recordBytes(body);
  const message = [
    "oc-stamp:v1",
    `address: ${address}`,
    `content_hash: sha256:${sha256Hex(bytes)}`,
    `content_length: ${String(bytes.length)}`,
    `content_mime: ${RECORD_MIME}`,
    `signed_at: ${signedAt}`,
  ].join("\n");
  return { message, id: sha256Hex(message) };
}

export interface CheckedSignature {
  address: Address;
  stampId: string;
  /** SHA-256 the OpenTimestamps proof must commit to (records.ts signatureDigest). */
  digest: string;
  signedAt: string;
  envelope: StampEnvelope;
}

/** Checks one stamp against a record. Returns null with a reason when it does not verify. */
export async function checkSignature(
  body: RecordBody,
  envelope: StampEnvelope,
): Promise<{ ok: true; sig: CheckedSignature } | { ok: false; reason: string }> {
  const bytes = recordBytes(body);
  if (envelope?.content?.mime !== RECORD_MIME)
    return { ok: false, reason: "not stamped as a Cohold record" };
  // The hash alone binds the content, but the signed message states the length too: it must be true.
  if (envelope.content.length !== bytes.length)
    return { ok: false, reason: "the stamp's content length does not match the record" };
  if (decodeAddress(String(envelope.signer?.address))?.network !== "mainnet")
    return { ok: false, reason: "the signer is not a mainnet Bitcoin address" };
  const res = await verifyStamp({
    envelope,
    content: bytes,
    verifyBip322: async (msg, sig, addr) => verifySignature(addr, msg, sig),
  });
  if (!res.ok) return { ok: false, reason: `${res.code}: ${res.message}` };
  const canon = canonicalSignature(envelope.sig.value);
  if (!canon) return { ok: false, reason: "signature is not in a recognised encoding" };
  return {
    ok: true,
    sig: {
      address: envelope.signer.address,
      stampId: envelope.id,
      digest: signatureDigest(envelope.id, canon),
      signedAt: envelope.signed_at,
      envelope,
    },
  };
}

export interface BundleRecord {
  body: RecordBody;
  stamps: StampEnvelope[];
}

export interface OtsAnchor {
  /** Base64 OpenTimestamps proof whose digest is the signature digest. */
  proof: string;
  /** The height the publisher claims; a verifier walks the proof and checks the header itself. */
  claimed_height: Height | null;
}

export interface Bundle {
  cohold_bundle: 1;
  venture: RecordId;
  /** The tip height the publisher saw when it wrote the bundle. Informational. */
  written_at_height: Height;
  records: BundleRecord[];
  /** Signature digest to its OpenTimestamps proof. */
  anchors: Record<string, OtsAnchor>;
}

export interface BundleReport {
  records: SignedRecord[];
  /** Per record id: each signature that verified, with its anchor if one checked out. */
  signatures: Record<
    RecordId,
    {
      address: Address;
      digest: string;
      signedAt: string;
      anchor: Height | null;
      anchorNote: string;
    }[]
  >;
  problems: { record: RecordId | null; reason: string }[];
  /**
   * Signatures whose anchor proof is in the bundle but didn't check out: forged, against a header
   * without the work it claims, or headers that couldn't be read. A proof still waiting for its
   * block, or a signature with no proof yet, is not a failure.
   */
  anchorFailures: { record: RecordId; address: Address; note: string }[];
}

/**
 * Resolves an anchor: walks the proof from the digest to a Bitcoin attestation and checks the
 * block header. Returns the height, or null with why not.
 */
export type AnchorCheck = (
  digest: string,
  anchor: OtsAnchor,
) => Promise<{ height: Height | null; note: string; failed?: boolean }>;

/** Verifies every record and signature in a bundle and returns what the fold takes. */
export async function verifyBundle(
  bundle: unknown,
  checkAnchor?: AnchorCheck,
): Promise<BundleReport> {
  const problems: BundleReport["problems"] = [];
  const anchorFailures: BundleReport["anchorFailures"] = [];
  const out: SignedRecord[] = [];
  const signatures: BundleReport["signatures"] = {};
  const b = bundle as Bundle;
  if (!b || typeof b !== "object" || b.cohold_bundle !== 1 || !Array.isArray(b.records)) {
    return {
      records: [],
      signatures: {},
      problems: [{ record: null, reason: "not a Cohold bundle (cohold_bundle: 1)" }],
      anchorFailures: [],
    };
  }
  const anchors = b.anchors && typeof b.anchors === "object" ? b.anchors : {};
  for (const [i, raw] of b.records.entries()) {
    let body: RecordBody;
    try {
      body = parseBody(raw?.body);
    } catch (e) {
      problems.push({
        record: null,
        reason: `record ${String(i)}: ${e instanceof ParseError ? e.message : String(e)}`,
      });
      continue;
    }
    // A body that parses must also be exactly its own canonical form once re-serialized.
    let same: boolean;
    try {
      same = canonicalJson(body) === canonicalJson(raw.body);
    } catch (e) {
      problems.push({ record: null, reason: `record ${String(i)}: ${String(e)}` });
      continue;
    }
    if (!same) {
      problems.push({
        record: null,
        reason: `record ${String(i)}: body has fields the parser dropped`,
      });
      continue;
    }
    const id = recordId(body);
    const sigs = new Map<Address, Height | null>();
    const list: BundleReport["signatures"][string] = [];
    for (const env of Array.isArray(raw.stamps) ? raw.stamps : []) {
      const checked = await checkSignature(body, env).catch((e: unknown) => ({
        ok: false as const,
        reason: e instanceof Error ? e.message : String(e),
      }));
      if (!checked.ok) {
        problems.push({ record: id, reason: `a signature failed: ${checked.reason}` });
        continue;
      }
      const s = checked.sig;
      let anchor: Height | null = null;
      let anchorNote = "no anchor in the bundle";
      const a = anchors[s.digest];
      if (a && checkAnchor) {
        const r = await checkAnchor(s.digest, a).catch((e: unknown) => ({
          height: null,
          note: `the anchor could not be checked: ${e instanceof Error ? e.message : String(e)}`,
          failed: true,
        }));
        anchor = r.height;
        anchorNote = r.note;
        if (r.failed === true && r.height === null)
          anchorFailures.push({ record: id, address: s.address, note: r.note });
      } else if (a) {
        anchorNote = "anchor not checked";
      }
      const prev = sigs.get(s.address);
      if (prev === undefined || (anchor !== null && (prev === null || anchor < prev)))
        sigs.set(s.address, anchor);
      list.push({ address: s.address, digest: s.digest, signedAt: s.signedAt, anchor, anchorNote });
    }
    signatures[id] = list;
    out.push({ id, body, signatures: sigs });
  }
  return { records: out, signatures, problems, anchorFailures };
}

/** A canonical, comparable digest of a state: what "the app and the verifier agree" means. */
export function stateRoot(state: unknown): string {
  return sha256Hex(canonicalJson(state));
}
