/**
 * Signing keys in the browser. The private key never leaves this device.
 *
 * - A passkey key is derived from the passkey's PRF output: HKDF-SHA256(prf, salt
 *   "cohold/v1/signing-key", info "secp256k1"). The same passkey gives the same key on any device
 *   it syncs to, so there is no seed phrase to lose, and the server stores only the address.
 * - A device key is random and kept in this browser's storage, for browsers without passkey PRF.
 * - A wallet key lives in the person's own wallet: they sign the 64-character stamp id there.
 */
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";

const PRF_INPUT = sha256(utf8ToBytes("cohold/v1/prf"));
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

export interface LocalKey {
  address: string;
  priv: string;
  credentialId?: string;
}

function validPriv(bytes: Uint8Array): string {
  const hex = bytesToHex(bytes);
  const k = BigInt(`0x${hex}`);
  if (k === 0n || k >= N)
    throw new Error("This passkey gave an unusable key. Try another passkey.");
  return hex;
}

export function keyFromPrf(prf: Uint8Array): LocalKey {
  const priv = validPriv(
    hkdf(sha256, prf, utf8ToBytes("cohold/v1/signing-key"), utf8ToBytes("secp256k1"), 32),
  );
  return { priv, address: addressFromPrivateKey(priv, "p2tr") };
}

const b64u = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64u = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } };

export function passkeysAvailable(): boolean {
  return typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials;
}

/** Creates a passkey and derives the signing key from it. */
/**
 * When a passkey can't derive a key (its authenticator has no PRF). Said where a person can act on
 * it from both the sign-in page and the key page: a key kept in this browser is made on the key page.
 */
const NO_PRF =
  "This passkey can't make a signing key: its device or password manager doesn't support it. Sign in with an email code instead; your key page can then keep a key in this browser.";

export async function createPasskeyKey(label: string): Promise<LocalKey> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { id: location.hostname, name: "Cohold" },
      user: { id: randomBytes(16), name: label, displayName: label },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      extensions: { prf: { eval: { first: PRF_INPUT } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was made.");
  const ext = cred.getClientExtensionResults() as PrfResults;
  const credentialId = b64u(cred.rawId);
  if (ext.prf?.enabled === false) throw new Error(NO_PRF);
  const first = ext.prf?.results?.first;
  // Some authenticators only answer PRF on a sign-in, not at creation: ask once more.
  if (!first) return unlockPasskey([credentialId]);
  return { ...keyFromPrf(new Uint8Array(first)), credentialId };
}

/** Asks for a passkey (one of `credentialIds`, or any if empty) and derives its signing key. */
export async function unlockPasskey(credentialIds: string[]): Promise<LocalKey> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId: location.hostname,
      userVerification: "required",
      allowCredentials: credentialIds.map((id) => ({ type: "public-key", id: fromB64u(id) })),
      extensions: { prf: { eval: { first: PRF_INPUT } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was chosen.");
  const first = (cred.getClientExtensionResults() as PrfResults).prf?.results?.first;
  if (!first) throw new Error(NO_PRF);
  return { ...keyFromPrf(new Uint8Array(first)), credentialId: b64u(cred.rawId) };
}

const STORE = "cohold.device-keys";

export function deviceKeys(): LocalKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "[]") as LocalKey[];
    return Array.isArray(v) ? v.filter((k) => k && typeof k.priv === "string") : [];
  } catch {
    return [];
  }
}

export function createDeviceKey(): LocalKey {
  const priv = validPriv(randomBytes(32));
  const key = { priv, address: addressFromPrivateKey(priv, "p2tr") };
  localStorage.setItem(STORE, JSON.stringify([...deviceKeys(), key]));
  return key;
}

export function sign(key: LocalKey, message: string): string {
  return signMessage(key.address, message, key.priv);
}

/** A device key's private key as WIF-free hex, for the person to back up. */
export function exportDeviceKey(address: string): string | undefined {
  return deviceKeys().find((k) => k.address === address)?.priv;
}
