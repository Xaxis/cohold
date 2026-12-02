/**
 * Canonical JSON for record bodies: RFC 8785 restricted to the values Cohold records use.
 *
 * - null, booleans, strings, safe integers, arrays and plain objects only. A float, NaN, an
 *   unsafe integer, undefined, an array with holes, a string or key with a lone surrogate, or any
 *   other value is refused rather than silently changed, so two implementations either agree byte
 *   for byte or one of them refuses.
 * - Object keys sorted by UTF-16 code units (RFC 8785 section 3.2.3), arrays keep their order.
 * - No insignificant whitespace and no trailing newline: the bytes are exactly the JSON text.
 *
 * A record's id is the SHA-256 of these bytes (records.ts).
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export class CanonicalError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path || "(root)"}: ${message}`);
    this.name = "CanonicalError";
    this.path = path;
  }
}

function serialize(value: unknown, path: string): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "string":
      // ECMAScript's string serialization is the one RFC 8785 specifies.
      if (!value.isWellFormed()) throw new CanonicalError(path, "string has a lone surrogate");
      return JSON.stringify(value);
    case "number":
      if (!Number.isSafeInteger(value)) {
        throw new CanonicalError(path, `only safe integers are allowed, got ${String(value)}`);
      }
      return Object.is(value, -0) ? "0" : String(value);
    case "object": {
      if (Array.isArray(value)) {
        const items: string[] = [];
        // A hole is not a value: map would skip it and JSON.stringify would write null.
        for (let i = 0; i < value.length; i++) {
          if (!(i in value))
            throw new CanonicalError(`${path}[${String(i)}]`, "arrays must not have holes");
          items.push(serialize(value[i], `${path}[${String(i)}]`));
        }
        return `[${items.join(",")}]`;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        throw new CanonicalError(path, "only plain objects are allowed");
      }
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const k of keys) {
        if (!k.isWellFormed()) throw new CanonicalError(path, "key has a lone surrogate");
        const v = obj[k];
        if (v === undefined) throw new CanonicalError(`${path}.${k}`, "undefined is not JSON");
        parts.push(`${JSON.stringify(k)}:${serialize(v, `${path}.${k}`)}`);
      }
      return `{${parts.join(",")}}`;
    }
    default:
      throw new CanonicalError(path, `${typeof value} is not JSON`);
  }
}

/** The canonical JSON text of a value. Throws CanonicalError on anything outside the subset. */
export function canonicalJson(value: unknown): string {
  return serialize(value, "");
}

export function canonicalBytes(value: unknown): Uint8Array {
  return utf8ToBytes(canonicalJson(value));
}

export function sha256Hex(bytes: Uint8Array | string): string {
  return bytesToHex(sha256(typeof bytes === "string" ? utf8ToBytes(bytes) : bytes));
}

/** True when the text is exactly the canonical form of what it parses to. */
export function isCanonicalText(text: string): boolean {
  try {
    return canonicalJson(JSON.parse(text)) === text;
  } catch {
    return false;
  }
}
