/**
 * Signing keys. Adding one proves control: the key signs a one-time statement naming the person.
 * A key can also sign someone in: the same, with a statement for signing in. The server only ever
 * sees addresses and signatures; private keys stay in the browser (or the person's wallet).
 */
import { decodeAddress, verifySignature } from "@orangecheck/bip322";
import { audit } from "../audit";
import { randomId, randomToken } from "../crypto";
import { pg } from "../db";
import { env } from "../env";
import { afterSignIn } from "./after-sign-in";
import { joinClosed, json, readBody, refuse, suspended } from "./flow";
import { take } from "./limits";
import { keyAddedMail, sendMail } from "./mail";
import { browserName, clientIp, ipPrefix } from "./people";
import { quietSignIn } from "./quiet";
import { cookieFor, createSession, isFresh } from "./sessions";
import { apiViewer } from "./viewer";

const LIFE_MS = 10 * 60 * 1000;
const KINDS = ["passkey", "device", "wallet"] as const;

function statementFor(purpose: "add_key" | "sign_in", nonce: string, personId?: string): string {
  const host = new URL(env().PUBLIC_ORIGIN).host;
  return purpose === "add_key"
    ? `${host} wants to confirm this key belongs to ${personId}.\nIt can sign records for you on Cohold.\nnonce: ${nonce}`
    : `Sign in to ${host}.\nnonce: ${nonce}`;
}

class KeyTaken extends Error {}

export async function newChallenge(
  req: Request,
  purpose: "add_key" | "sign_in",
): Promise<Response> {
  // Only Cohold's own pages ask for a statement to sign (LOW-4 of the orangecheck review).
  const input = await readBody(req);
  if (input instanceof Response) return input;
  let personId: string | null = null;
  if (purpose === "add_key") {
    const v = await apiViewer(req);
    if (v instanceof Response) return v;
    // Refused before the browser makes a passkey that could never be added.
    if (!isFresh(v.session))
      return refuse(403, "not_fresh", "For your safety, sign in again, then add the key.");
    personId = v.personId;
  } else {
    // Asked for with no session, and each one is a row: a network gets a few a minute.
    const room = await take([
      { name: "challenge-ip-h", who: ipPrefix(clientIp(req.headers)), limit: 120, windowSec: 3600 },
    ]);
    if (!room.ok)
      return refuse(429, "slow_down", "Too many sign-in attempts from here. Try again later.", {
        retry_after: room.retryAfterSec,
      });
  }
  const id = randomToken(18);
  const statement = statementFor(purpose, id, personId ?? undefined);
  await pg()`insert into cohold.challenges (id, purpose, person_id, statement, expires_at)
    values (${id}, ${purpose}, ${personId}, ${statement}, ${new Date(Date.now() + LIFE_MS)})`;
  await pg()`delete from cohold.challenges where expires_at < now()`;
  return json(200, { id, statement });
}

async function takeChallenge(id: string, purpose: string) {
  const [c] = await pg()<{ statement: string; person_id: string | null }[]>`
    delete from cohold.challenges where id = ${id} and purpose = ${purpose} and expires_at > now()
    returning statement, person_id`;
  return c;
}

function verifies(address: string, message: string, signature: string): boolean {
  try {
    return verifySignature(address, message, signature);
  } catch {
    return false;
  }
}

function mainnet(address: string): boolean {
  try {
    const d = decodeAddress(address);
    return d?.network === "mainnet" && d.type !== "p2wsh";
  } catch {
    return false;
  }
}

export async function addKey(req: Request): Promise<Response> {
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  const input = await readBody(req);
  if (input instanceof Response) return input;
  const { challenge, address, signature, kind, credential_id, label } = input as Record<
    string,
    string
  >;
  if (typeof address !== "string" || !mainnet(address))
    return refuse(400, "bad_address", "That isn't a Bitcoin mainnet address Cohold can verify.");
  if (!KINDS.includes(kind as (typeof KINDS)[number]))
    return refuse(400, "bad_request", "Unknown key kind.");
  // A key signs records under this person's name: a session someone copied long after its
  // sign-in must not be able to attach one (THREAT_MODEL T18).
  if (!isFresh(v.session))
    return refuse(403, "not_fresh", "For your safety, sign in again, then add the key.");
  const c = await takeChallenge(String(challenge), "add_key");
  if (!c || c.person_id !== v.personId)
    return refuse(410, "expired", "That confirmation expired. Try again.");
  const ok = verifies(address, c.statement, String(signature));
  if (!ok) return refuse(400, "bad_signature", "The signature doesn't match the key.");
  const added = await pg()`
    insert into cohold.keys (address, person_id, kind, credential_id, label, statement, signature)
    values (${address}, ${v.personId}, ${kind}, ${typeof credential_id === "string" ? credential_id.slice(0, 512) : null},
            ${typeof label === "string" ? label.slice(0, 60) : ""}, ${c.statement}, ${String(signature)})
    on conflict (address) do nothing`;
  if (added.count === 0) return refuse(409, "taken", "That key is already someone's on Cohold.");
  await audit({ actor: v.personId, action: "key.added", detail: { address, kind } });
  if (v.email) {
    const notice = { address, kind: String(kind) };
    const mail = keyAddedMail(v.email, notice, env().PUBLIC_ORIGIN, randomToken(16));
    await sendMail(mail).catch((e: unknown) =>
      console.error("key notice failed:", e instanceof Error ? e.message : e),
    );
  }
  return json(200, { ok: true, address });
}

/**
 * Signs in with a key. With `create`, a key no account uses yet starts a new account: someone can
 * join with nothing but a passkey, no email. New accounts are limited per network.
 */
export async function keySignIn(req: Request): Promise<Response> {
  const input = await readBody(req);
  if (input instanceof Response) return input;
  const { challenge, address, signature, kind, credential_id, name } = input as Record<
    string,
    string
  >;
  const c = await takeChallenge(String(challenge), "sign_in");
  if (!c) return refuse(410, "expired", "That sign-in expired. Try again.");
  if (!verifies(String(address), c.statement, String(signature)))
    return refuse(400, "bad_signature", "The signature doesn't match the key.");
  const ip = ipPrefix(clientIp(req.headers));
  let [k] = await pg()<
    { person_id: string }[]
  >`select person_id from cohold.keys where address = ${String(address)}`;
  let created = false;
  if (k) {
    const gate = await suspended(k.person_id);
    if (gate) return gate;
  }
  if (!k) {
    if (input.create !== true)
      return refuse(404, "unknown_key", "No Cohold account uses that key yet.");
    const closed = await joinClosed();
    if (closed) return closed;
    if (!mainnet(String(address)))
      return refuse(400, "bad_address", "That isn't a key Cohold can use.");
    const display = typeof name === "string" ? name.normalize("NFC").trim().slice(0, 80) : "";
    if (!display) return refuse(400, "bad_name", "Tell us the name you sign with.");
    const room = await take([
      { name: "join-ip-h", who: ip, limit: 10, windowSec: 3600 },
      { name: "join-all-h", who: "all", limit: 300, windowSec: 3600 },
    ]);
    if (!room.ok)
      return refuse(429, "slow_down", "Too many new accounts from here. Try again later.", {
        retry_after: room.retryAfterSec,
      });
    // The account and its key in one write: if a racing join with the same key won, this is a
    // sign-in to that account, and no nameless account is left behind.
    const personId = `p_${randomId(14)}`;
    const made = await pg()
      .begin(async (tx) => {
        await tx`insert into cohold.people (id, display_name) values (${personId}, ${display})`;
        const [added] = await tx<{ address: string }[]>`
        insert into cohold.keys (address, person_id, kind, credential_id, label, statement, signature)
        values (${String(address)}, ${personId}, ${kind === "device" ? "device" : "passkey"},
                ${typeof credential_id === "string" ? credential_id.slice(0, 512) : null},
                ${kind === "device" ? "This browser" : "Passkey"}, ${c.statement}, ${String(signature)})
        on conflict (address) do nothing returning address`;
        if (!added) throw new KeyTaken();
        return true;
      })
      .catch((e: unknown) => {
        if (e instanceof KeyTaken) return false;
        throw e;
      });
    if (made) {
      k = { person_id: personId };
      created = true;
    } else {
      [k] = await pg()<{ person_id: string }[]>`
        select person_id from cohold.keys where address = ${String(address)}`;
      if (!k) return refuse(409, "taken", "That key changed hands while joining. Try again.");
      const gate = await suspended(k.person_id);
      if (gate) return gate;
    }
  }
  const { token, session } = await createSession(k.person_id, null, {
    userAgent: browserName(req.headers.get("user-agent")),
    ipPrefix: ip,
  });
  await audit({
    actor: k.person_id,
    action: created ? "auth.joined_key" : "auth.signed_in_key",
    detail: { ip, address },
  });
  afterSignIn(k.person_id, { joined: created, via: "key", quiet: quietSignIn(req) });
  return json(200, { ok: true, new_person: created }, [["set-cookie", cookieFor(token, session)]]);
}

/** The passkey credentials behind a person's keys, for the browser to ask for the right one. */
export async function passkeysFor(personId: string) {
  return pg()<{ address: string; credential_id: string; label: string }[]>`
    select address, credential_id, label from cohold.keys
     where person_id = ${personId} and kind = 'passkey' and credential_id is not null`;
}
