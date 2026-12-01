/**
 * Test kit: deterministic keys, signing, and a small builder for ventures. Keys are fixed so the
 * vectors are reproducible; never use them for anything else.
 */
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";
import { checkSignature, type Signer, signRecord } from "../src/bundle.ts";
import { defaultCharter, defaultVesting } from "../src/defaults.ts";
import type { SignedRecord } from "../src/fold.ts";
import { recordId } from "../src/records.ts";
import type {
  Address,
  Charter,
  FormationBody,
  Height,
  Issuance,
  RecordBody,
  RecordId,
} from "../src/types.ts";

const AUX = new Uint8Array(32);

export interface Key extends Signer {
  name: string;
  priv: string;
}

export function key(name: string, n: number): Key {
  const priv = n.toString(16).padStart(64, "0");
  const address = addressFromPrivateKey(priv, "p2tr");
  return {
    name,
    priv,
    address,
    signMessage: async (m) => signMessage(address, m, priv, { auxRand: AUX }),
  };
}

export const ADA = key("Ada", 1);
export const BEN = key("Ben", 2);
export const CY = key("Cy", 3);
export const DEE = key("Dee", 4);
export const EVE = key("Eve", 5);

export const H0 = 900_000;
export const SIGNED_AT = "2026-12-01T00:00:00Z";

/** A record with real signatures, and the anchor height for each signer. */
export async function signed(
  body: RecordBody,
  signers: Key[],
  anchors: (Height | null)[] | Height | null,
): Promise<SignedRecord & { stamps: Awaited<ReturnType<typeof signRecord>>[] }> {
  const map = new Map<Address, Height | null>();
  const stamps = [];
  for (const [i, k] of signers.entries()) {
    const env = await signRecord(body, k, SIGNED_AT);
    const c = await checkSignature(body, env);
    if (!c.ok) throw new Error(c.reason);
    stamps.push(env);
    map.set(k.address, Array.isArray(anchors) ? (anchors[i] ?? null) : anchors);
  }
  return { id: recordId(body), body, signatures: map, stamps };
}

/** Unsigned shortcut for logic tests: signatures are asserted, not computed. */
export function asSigned(
  body: RecordBody,
  signers: (Key | Address)[],
  anchor: Height | null | (Height | null)[],
): SignedRecord {
  const map = new Map<Address, Height | null>();
  for (const [i, k] of signers.entries()) {
    map.set(
      typeof k === "string" ? k : k.address,
      Array.isArray(anchor) ? (anchor[i] ?? null) : anchor,
    );
  }
  return { id: recordId(body), body, signatures: map };
}

export function issuance(
  k: Key,
  shares: number,
  vesting: Issuance["vesting"] = null,
  cls = "common",
): Issuance {
  return { holder: k.address, name: k.name, class: cls, shares, vesting, register_ref: "" };
}

export function formation(
  founders: Key[],
  issuances: Issuance[],
  charter: Charter = defaultCharter(),
  height = H0,
): FormationBody {
  return {
    cohold: 1,
    type: "formation",
    name: "Acme Labs",
    nonce: "00112233445566778899aabbccddeeff",
    height,
    entity: null,
    founders: founders.map((f) => ({ address: f.address, name: f.name, role: "Founder" })),
    charter,
    issuances,
  };
}

/** Two founders, 6,000,000 and 4,000,000 shares on the default four-year schedule. */
export function twoFounders(charter: Charter = defaultCharter()): {
  body: FormationBody;
  rec: SignedRecord;
  id: RecordId;
} {
  const body = formation(
    [ADA, BEN],
    [issuance(ADA, 6_000_000, defaultVesting(H0)), issuance(BEN, 4_000_000, defaultVesting(H0))],
    charter,
  );
  const rec = asSigned(body, [ADA, BEN], H0 + 1);
  return { body, rec, id: rec.id };
}
