/**
 * The owner's operations console. Cohold tells it about sign-ups, sign-ins and errors, and answers
 * its signed owner requests at /api/owner: how many people there are, finding one, and signing one
 * out everywhere. Nothing about people is kept there; it asks, Cohold answers.
 *
 * Its address and header prefix come from settings (OPS_ORIGIN, OPS_HEADER), so this public repo
 * names no private service. Without them, or without a key, nothing is sent and /api/owner answers
 * 503. User ids leave hashed; emails go only in answers to the owner's own signed requests.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const PUSH_KEY = /^ov_([a-z0-9]{12})\.([A-Za-z0-9_-]{43})$/;
const ADMIN_KEY = /^ova_([a-z0-9]{12})\.([A-Za-z0-9_-]{43})$/;
const SKEW_MS = 60_000;

interface Console {
  origin: string;
  header: string;
}

function consoleConfig(): Console | null {
  const origin = process.env.OPS_ORIGIN?.trim() ?? "";
  const header = process.env.OPS_HEADER?.trim() ?? "";
  return /^https:\/\/[a-z0-9.-]+$/.test(origin) && /^x-[a-z]+(-[a-z]+)*$/.test(header)
    ? { origin, header }
    : null;
}

/** The first 32 hex of sha256("<keyId>:<userId>"), as the console's own client hashes ids. */
export function hashUser(keyId: string, userId: string): string {
  return createHash("sha256").update(`${keyId}:${userId}`).digest("hex").slice(0, 32);
}

export interface OpsEvent {
  type: "user.signup" | "user.signin" | "error" | (string & {});
  /** Cohold's own person id; hashed before it leaves. */
  user?: string;
  summary?: string;
  props?: Record<string, string | number | boolean>;
}

/** Sends events. Never throws and never makes a caller wait longer than 5 seconds. */
export async function pushEvents(events: OpsEvent[]): Promise<void> {
  const c = consoleConfig();
  const key = PUSH_KEY.exec(process.env.OPS_PUSH_KEY?.trim() ?? "");
  // Only the live site reports: local runs and test flows share the database, not the counts.
  if (!c || !key || events.length === 0 || process.env.VERCEL_ENV !== "production") return;
  const [, keyId, secret] = key as unknown as [string, string, string];
  const at = new Date().toISOString();
  const body = JSON.stringify({
    events: events.slice(0, 100).map((e) => ({
      id: randomUUID(),
      type: e.type,
      at,
      ...(e.user ? { user: hashUser(keyId, e.user) } : {}),
      ...(e.summary ? { summary: e.summary.slice(0, 200) } : {}),
      ...(e.props ? { props: e.props } : {}),
    })),
  });
  const ts = String(Date.now());
  try {
    await fetch(`${c.origin}/api/ingest`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [`${c.header}-key`]: keyId,
        [`${c.header}-timestamp`]: ts,
        [`${c.header}-signature`]: `v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`,
      },
      body,
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.warn("ops push failed:", e instanceof Error ? e.message : e);
  }
}

// ── The owner contract ─────────────────────────────────────────────────────────────────────────

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export interface OwnerPerson {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface OwnerDeps {
  now: () => number;
  /** True the first time a nonce is seen within its window, false for a replay. */
  firstUse: (nonce: string, until: Date) => Promise<boolean>;
  snapshot: () => Promise<{ total: number; newToday: number; active7d: number }>;
  people: (q: string) => Promise<OwnerPerson[]>;
  /** Each act on one person; what it returns is shown to the owner as written. */
  acts: Record<OwnerAct, (personId: string) => Promise<string>>;
  /** What waits on the owner, each with a link into the desk. */
  waiting?: () => Promise<
    { kind: string; id: string; title: string; at: string | null; url: string }[]
  >;
  /** On/off settings the owner may flip from the console. */
  switches?: () => Promise<{ name: string; label: string; on: boolean }[]>;
  flip?: (name: string, on: boolean) => Promise<string>;
  /** The desk, for everything else. */
  console?: string;
}

export const OWNER_ACTS = ["sign_out", "suspend", "restore"] as const;
export type OwnerAct = (typeof OWNER_ACTS)[number];

/**
 * Checks a signed owner request and answers it: GET ?op=snapshot, GET ?op=people&q=, POST
 * {"op":"act","act":"sign_out"|"suspend"|"restore","person"} and {"op":"switch","name","on"}. Signed over "<ts>.<nonce>.<METHOD> <path+search>\n<body>"
 * with the admin key; stale (over a minute), replayed or wrongly signed requests get a bare 401.
 */
export async function answerOwner(
  req: Request,
  deps: OwnerDeps,
  env: { key?: string; header?: string } = {
    key: process.env.OPS_ADMIN_KEY,
    header: consoleConfig()?.header,
  },
): Promise<Response> {
  try {
    const key = ADMIN_KEY.exec(env.key?.trim() ?? "");
    if (!key || !env.header) return json(503, { error: "not_configured" });
    if (req.method !== "GET" && req.method !== "POST")
      return json(405, { error: "method_not_allowed" });
    const [, keyId, secret] = key as unknown as [string, string, string];
    const h = req.headers;
    const ts = h.get(`${env.header}-timestamp`) ?? "";
    const nonce = h.get(`${env.header}-nonce`) ?? "";
    const sig = /^v1=([0-9a-f]{64})$/.exec(h.get(`${env.header}-signature`) ?? "")?.[1];
    const now = deps.now();
    const fresh = /^\d{10,16}$/.test(ts) && Math.abs(now - Number(ts)) <= SKEW_MS;
    if (h.get(`${env.header}-key`) !== keyId || !fresh || !/^[0-9a-f]{16,64}$/.test(nonce) || !sig)
      return json(401, { error: "unauthorized" });
    const body = req.method === "POST" ? await req.text() : "";
    if (body.length > 16_000) return json(413, { error: "too_large" });
    const url = new URL(req.url);
    const want = createHmac("sha256", secret)
      .update(`${ts}.${nonce}.${req.method} ${url.pathname}${url.search}\n${body}`)
      .digest();
    const got = Buffer.from(sig, "hex");
    if (got.length !== want.length || !timingSafeEqual(got, want))
      return json(401, { error: "unauthorized" });
    if (!(await deps.firstUse(nonce, new Date(now + 2 * SKEW_MS))))
      return json(401, { error: "unauthorized" });

    if (req.method === "GET") {
      const op = url.searchParams.get("op");
      if (op === "snapshot")
        return json(200, {
          v: 1,
          snapshot: {
            people: await deps.snapshot(),
            ...(deps.waiting ? { waiting: await deps.waiting() } : {}),
            ...(deps.switches ? { switches: await deps.switches() } : {}),
            ...(deps.console ? { console: deps.console } : {}),
          },
          can: { people: true, acts: [...OWNER_ACTS], switches: !!deps.flip },
          at: new Date(now).toISOString(),
        });
      if (op === "people") {
        const q = (url.searchParams.get("q") ?? "").trim();
        if (q.length < 2 || q.length > 200)
          return json(400, { error: "invalid", message: "Search for 2 to 200 characters." });
        return json(200, { v: 1, people: (await deps.people(q)).slice(0, 25) });
      }
      return json(400, { error: "invalid", message: "Unknown op." });
    }
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(body) as Record<string, unknown>;
    } catch {
      return json(400, { error: "invalid", message: "The body isn't JSON." });
    }
    if (input.op === "switch") {
      if (!deps.flip) return json(400, { error: "unsupported", message: "No switches here." });
      const name = typeof input.name === "string" ? input.name : "";
      if (!/^[a-z_]{1,60}$/.test(name) || typeof input.on !== "boolean")
        return json(400, { error: "invalid", message: "Which switch, on or off?" });
      return json(200, { v: 1, ok: true, said: await deps.flip(name, input.on) });
    }
    if (input.op !== "act") return json(400, { error: "invalid", message: "Unknown op." });
    const act = OWNER_ACTS.find((a) => a === input.act);
    if (!act) return json(400, { error: "unsupported", message: "That act isn't offered here." });
    const person = typeof input.person === "string" ? input.person : "";
    if (!/^p_[A-Za-z0-9_-]{1,40}$/.test(person))
      return json(400, { error: "invalid", message: "Which person?" });
    return json(200, { v: 1, ok: true, said: await deps.acts[act](person) });
  } catch (e) {
    console.error("owner request failed:", e instanceof Error ? e.message : e);
    return json(500, { error: "internal" });
  }
}
