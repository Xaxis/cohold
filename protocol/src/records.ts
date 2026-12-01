/**
 * Records and their ids. A record is a body (canonical JSON) plus signatures. Each signature is an
 * OC Stamp envelope over the body's bytes, so a record's id is exactly the stamps' content hash.
 */
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { canonicalJson, sha256Hex } from "./canonical.ts";
import type { RecordBody, RecordId } from "./types.ts";

/** The media type every Cohold record is stamped as. */
export const RECORD_MIME = "application/vnd.cohold.record+json";

/**
 * A record's bytes: its canonical JSON followed by one LF, the byte form OC Vote and OC Lock use
 * for their JSON ids. These bytes are what each signer stamps.
 */
export function recordText(body: RecordBody): string {
  return `${canonicalJson(body)}\n`;
}

export function recordBytes(body: RecordBody): Uint8Array {
  return utf8ToBytes(recordText(body));
}

/** A record's id: SHA-256 of its bytes, 64 lowercase hex. Equal to its stamps' content hash. */
export function recordId(body: RecordBody): RecordId {
  return sha256Hex(recordBytes(body));
}

/**
 * What gets anchored to Bitcoin for one signature. An OC Stamp's id covers the stamped text but not
 * the signature, so anchoring the id alone would let a key holder anchor several texts in advance
 * and sign whichever suits them after a deadline. Anchoring this digest dates the signature itself.
 * The signature must be in canonical form (bip322 canonicalSignature) before it is hashed.
 */
export function signatureDigest(stampId: string, canonicalSig: string): string {
  return sha256Hex(`cohold-sig:v1\n${stampId}\n${canonicalSig}`);
}

/** The register entries: chained by `prev`. */
export const REGISTER_TYPES = [
  "issue",
  "proposal",
  "resolution",
  "milestone",
  "rekey",
  "resign",
] as const;
export type RegisterType = (typeof REGISTER_TYPES)[number];

export function isRegister(body: RecordBody): body is Extract<RecordBody, { prev: string }> {
  return (REGISTER_TYPES as readonly string[]).includes(body.type);
}

/** The id of lot `index` issued by record `id`. */
export function lotId(id: RecordId, index: number): string {
  return `${id}:${String(index)}`;
}
