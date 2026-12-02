/**
 * Lightning for patronage: a venture's Lightning address (LNURL-pay, LUD-16), invoices for a gift,
 * and proof that one was paid (LUD-21 verify, checked against the invoice's payment hash).
 *
 * Cohold never holds the sats. The backer's wallet pays the founders' own Lightning provider. All
 * Cohold does is ask that provider for an invoice and, where the provider supports it, ask whether
 * the invoice was paid. A preimage that hashes to the invoice's payment hash is proof of payment
 * that anyone can check; "the founders say they received it" is shown as exactly that.
 *
 * The provider's host comes from people, so every request here goes through `getJson`: https only,
 * no redirects, a short timeout, a size cap, and a DNS lookup that refuses private and local
 * addresses at connect time (so a name that changes its answer between check and use is refused).
 */
import "server-only";
import { createHash } from "node:crypto";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { bech32 } from "@scure/base";

const TIMEOUT_MS = 6000;
const MAX_BYTES = 64 * 1024;

export class LightningError extends Error {}

/** IPv4 and IPv6 ranges no public Lightning provider lives in. */
function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
  return (
    v === "::" ||
    v === "::1" ||
    v.startsWith("fc") ||
    v.startsWith("fd") ||
    v.startsWith("fe8") ||
    v.startsWith("fe9") ||
    v.startsWith("fea") ||
    v.startsWith("feb") ||
    v.startsWith("ff")
  );
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => privateIp(a.address));
    if (bad || list.length === 0) {
      return callback(new LightningError(`${hostname} is not a public host`), "", 4);
    }
    if ((options as { all?: boolean }).all) {
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    }
    const first = list[0] as LookupAddress;
    callback(null, first.address, first.family);
  });
};

/** GETs JSON from a public https URL, or throws a LightningError saying why not. */
export async function getJson(raw: string): Promise<Record<string, unknown>> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LightningError("not a URL");
  }
  if (url.protocol !== "https:") throw new LightningError("the provider must use https");
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) throw new LightningError("no bare IP addresses");
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        lookup: publicLookup,
        timeout: TIMEOUT_MS,
        headers: { accept: "application/json", "user-agent": "Cohold" },
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 300) {
          res.resume();
          return reject(new LightningError(`${url.host} answered ${String(res.statusCode)}`));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy(new LightningError(`${url.host} sent too much`));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          try {
            const v = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
            if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
            resolve(v as Record<string, unknown>);
          } catch {
            reject(new LightningError(`${url.host} did not send JSON`));
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new LightningError(`${url.host} took too long`)));
    req.on("error", (e) =>
      reject(
        e instanceof LightningError ? e : new LightningError(`${url.host} could not be reached`),
      ),
    );
    req.end();
  });
}

const ADDRESS = /^([a-z0-9._+-]{1,64})@([a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+)$/;

/** A Lightning address in its one accepted form (lowercase name@domain), or null. */
export function parseLightningAddress(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const v = input.trim().toLowerCase();
  return ADDRESS.test(v) && v.length <= 200 ? v : null;
}

export interface PayRequest {
  callback: string;
  metadata: string;
  minSats: number;
  maxSats: number;
  commentAllowed: number;
}

/** The address's LNURL-pay parameters (LUD-06, LUD-16). */
export async function payRequest(address: string): Promise<PayRequest> {
  const m = ADDRESS.exec(address);
  if (!m) throw new LightningError("not a Lightning address");
  const [, name, domain] = m;
  const r = await getJson(`https://${domain}/.well-known/lnurlp/${name}`);
  if (r.status === "ERROR") throw new LightningError(`${domain}: ${String(r.reason ?? "refused")}`);
  const { callback, metadata, minSendable, maxSendable } = r;
  if (r.tag !== "payRequest" || typeof callback !== "string" || typeof metadata !== "string") {
    throw new LightningError(`${domain} does not offer Lightning payments to this address`);
  }
  if (typeof minSendable !== "number" || typeof maxSendable !== "number") {
    throw new LightningError(`${domain} gave no amount limits`);
  }
  return {
    callback,
    metadata,
    minSats: Math.ceil(minSendable / 1000),
    maxSats: Math.floor(maxSendable / 1000),
    commentAllowed: typeof r.commentAllowed === "number" ? r.commentAllowed : 0,
  };
}

export interface Bolt11 {
  network: "bitcoin";
  amountMsat: bigint | null;
  paymentHash: string;
  descriptionHash: string | null;
  createdAt: number;
  expirySec: number;
}

const MULTIPLIER: Record<string, bigint> = { m: 100_000_000n, u: 100_000n, n: 100n };

/** Reads what a mainnet BOLT 11 invoice commits to. It does not check the node's signature. */
export function decodeBolt11(pr: string): Bolt11 {
  let hrp: string;
  let words: number[];
  try {
    ({ prefix: hrp, words } = bech32.decode(pr.toLowerCase() as `${string}1${string}`, false));
  } catch {
    throw new LightningError("not a Lightning invoice");
  }
  const hm = /^lnbc(?:(\d+)([munp])?)?$/.exec(hrp);
  if (!hm) throw new LightningError("not a Bitcoin mainnet invoice");
  let amountMsat: bigint | null = null;
  if (hm[1]) {
    const n = BigInt(hm[1]);
    const unit = hm[2];
    if (!unit) amountMsat = n * 100_000_000_000n;
    else if (unit === "p") {
      if (n % 10n !== 0n) throw new LightningError("the invoice amount is not whole millisats");
      amountMsat = n / 10n;
    } else amountMsat = n * (MULTIPLIER[unit] as bigint);
  }
  const data = words.slice(0, -104);
  const int = (ws: number[]) => ws.reduce((acc, w) => acc * 32 + w, 0);
  const createdAt = int(data.slice(0, 7));
  let paymentHash: string | null = null;
  let descriptionHash: string | null = null;
  let expirySec = 3600;
  let i = 7;
  while (i + 3 <= data.length) {
    const type = data[i] as number;
    const len = int(data.slice(i + 1, i + 3));
    const field = data.slice(i + 3, i + 3 + len);
    i += 3 + len;
    if (type === 1 && len === 52)
      paymentHash = Buffer.from(bech32.fromWordsUnsafe(field) ?? []).toString("hex");
    else if (type === 23 && len === 52)
      descriptionHash = Buffer.from(bech32.fromWordsUnsafe(field) ?? []).toString("hex");
    else if (type === 6) expirySec = int(field);
  }
  if (paymentHash?.length !== 64) throw new LightningError("the invoice has no payment hash");
  return { network: "bitcoin", amountMsat, paymentHash, descriptionHash, createdAt, expirySec };
}

const sha256Hex = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

export interface Invoice {
  pr: string;
  paymentHash: string;
  verifyUrl: string | null;
  expiresAt: Date;
}

/**
 * Asks the address's provider for an invoice of exactly `sats`, and checks that the invoice is for
 * that amount, on mainnet, and for this address's metadata (its description hash, LUD-06).
 */
export async function invoiceFor(address: string, sats: number, comment: string): Promise<Invoice> {
  const p = await payRequest(address);
  if (sats < p.minSats || sats > p.maxSats) {
    throw new LightningError(
      `this address takes between ${p.minSats.toLocaleString("en-US")} and ${p.maxSats.toLocaleString("en-US")} sats`,
    );
  }
  const url = new URL(p.callback);
  url.searchParams.set("amount", String(sats * 1000));
  if (comment && p.commentAllowed > 0)
    url.searchParams.set("comment", comment.slice(0, p.commentAllowed));
  const r = await getJson(url.toString());
  if (r.status === "ERROR") throw new LightningError(String(r.reason ?? "the provider refused"));
  if (typeof r.pr !== "string") throw new LightningError("the provider sent no invoice");
  const inv = decodeBolt11(r.pr);
  if (inv.amountMsat !== BigInt(sats) * 1000n) {
    throw new LightningError("the provider's invoice is for a different amount");
  }
  if (inv.descriptionHash !== null && inv.descriptionHash !== sha256Hex(p.metadata)) {
    throw new LightningError("the provider's invoice is not for this address");
  }
  const verifyUrl =
    typeof r.verify === "string" && r.verify.startsWith("https://") ? r.verify : null;
  return {
    pr: r.pr,
    paymentHash: inv.paymentHash,
    verifyUrl,
    expiresAt: new Date((inv.createdAt + inv.expirySec) * 1000),
  };
}

/** A preimage is proof of payment when it hashes to the invoice's payment hash. */
export function provesPayment(preimage: unknown, paymentHash: string): preimage is string {
  return (
    typeof preimage === "string" &&
    /^[0-9a-f]{64}$/i.test(preimage) &&
    sha256Hex(Buffer.from(preimage, "hex")) === paymentHash
  );
}

/** Asks the provider whether the invoice was paid (LUD-21). Returns the proving preimage, or null. */
export async function checkPaid(verifyUrl: string, paymentHash: string): Promise<string | null> {
  const r = await getJson(verifyUrl);
  if (r.status === "ERROR" || r.settled !== true) return null;
  return provesPayment(r.preimage, paymentHash) ? String(r.preimage).toLowerCase() : null;
}
