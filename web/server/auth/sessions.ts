/**
 * Browser sessions. The cookie carries 32 random bytes; the database keeps only their SHA-256, so
 * reading the sessions table never yields a working cookie. A session belongs to a person row and
 * dies with it.
 */
import { randomId, randomToken, sha256 } from "../crypto";
import { pg } from "../db";

export const COOKIE = "__Host-cohold_session";
export const IDLE_SEC = 14 * 24 * 3600;
export const MAX_SEC = 60 * 24 * 3600;
/** A session in use is marked seen (and its idle time renewed) at most this often. */
const TOUCH_EVERY_MS = 15 * 60 * 1000;
/** How long after signing in someone may change how they sign in or claim their identity. */
export const FRESH_MS = 10 * 60 * 1000;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export interface Session {
  id: string;
  personId: string;
  /** The address signed in with, or null for a key or orangecheck sign-in. */
  email: string | null;
  createdAt: Date;
  seenAt: Date;
  idleUntil: Date;
  endsAt: Date;
  userAgent: string | null;
  ipPrefix: string | null;
  /** For a session started by orangecheck sign-in: its token's handle, audience and issue time. */
  oc: OcClaims | null;
}

export interface OcClaims {
  rh: string;
  aud: string;
  iat: number;
}

interface Row {
  id: string;
  person_id: string;
  email: string | null;
  created_at: Date;
  seen_at: Date;
  idle_until: Date;
  ends_at: Date;
  user_agent: string | null;
  ip_prefix: string | null;
  oc_rh: string | null;
  oc_aud: string | null;
  oc_iat: string | number | null;
}

const fromRow = (r: Row): Session => ({
  id: r.id,
  personId: r.person_id,
  email: r.email,
  createdAt: r.created_at,
  seenAt: r.seen_at,
  idleUntil: r.idle_until,
  endsAt: r.ends_at,
  userAgent: r.user_agent,
  ipPrefix: r.ip_prefix,
  oc:
    r.oc_rh && r.oc_aud && r.oc_iat !== null
      ? { rh: r.oc_rh, aud: r.oc_aud, iat: Number(r.oc_iat) }
      : null,
});

/** Signed in within the last few minutes: fresh enough to change how this person signs in. */
export const isFresh = (s: Pick<Session, "createdAt">, now = Date.now()): boolean =>
  now - s.createdAt.getTime() <= FRESH_MS;

/** The person for an email address, created on its first verified sign-in. */
export async function personFor(email: string): Promise<{ id: string; created: boolean }> {
  const [row] = await pg()<{ id: string; created: boolean }[]>`
    insert into cohold.people (id, email) values (${`p_${randomId(14)}`}, ${email})
    on conflict (email) do update set email = excluded.email
    returning id, (xmax = 0) as created`;
  if (!row) throw new Error("Finding the person returned no row.");
  return row;
}

export async function createSession(
  personId: string,
  email: string | null,
  meta: { userAgent: string | null; ipPrefix: string; oc?: OcClaims },
): Promise<{ token: string; session: Session }> {
  const token = randomToken(32);
  const now = Date.now();
  const [row] = await pg()<Row[]>`
    insert into cohold.sessions (id, token_hash, person_id, email, idle_until, ends_at, user_agent,
                                 ip_prefix, oc_rh, oc_aud, oc_iat)
    values (${`s_${randomToken(9)}`}, ${sha256(token)}, ${personId}, ${email},
            ${new Date(now + IDLE_SEC * 1000)}, ${new Date(now + MAX_SEC * 1000)},
            ${meta.userAgent}, ${meta.ipPrefix}, ${meta.oc?.rh ?? null}, ${meta.oc?.aud ?? null},
            ${meta.oc?.iat ?? null})
    returning *`;
  if (!row) throw new Error("Creating a session returned no row.");
  return { token, session: fromRow(row) };
}

/** The live session behind a cookie token; `touched` when this use renewed it. */
export async function findSession(
  token: string | undefined,
): Promise<{ session: Session; touched: boolean } | undefined> {
  if (!token || !TOKEN.test(token)) return undefined;
  const [row] = await pg()<Row[]>`
    select * from cohold.sessions
    where token_hash = ${sha256(token)} and idle_until > now() and ends_at > now()
    limit 1`;
  if (!row) return undefined;
  const s = fromRow(row);
  const now = new Date();
  if (now.getTime() - s.seenAt.getTime() < TOUCH_EVERY_MS) return { session: s, touched: false };
  const idleUntil = new Date(Math.min(now.getTime() + IDLE_SEC * 1000, s.endsAt.getTime()));
  await pg()`update cohold.sessions set seen_at = ${now}, idle_until = ${idleUntil} where id = ${s.id}`;
  return { session: { ...s, seenAt: now, idleUntil }, touched: true };
}

export async function endSessionByToken(token: string | undefined): Promise<void> {
  if (!token || !TOKEN.test(token)) return;
  await pg()`delete from cohold.sessions where token_hash = ${sha256(token)}`;
}

export async function endSession(id: string, personId: string): Promise<void> {
  await pg()`delete from cohold.sessions where id = ${id} and person_id = ${personId}`;
}

/**
 * Signs a person out everywhere: every browser session, and every app they connected (MCP), whose
 * tokens would otherwise outlive the sessions they were allowed from.
 */
export async function endAllSessions(personId: string): Promise<number> {
  const rows = await pg()`delete from cohold.sessions where person_id = ${personId}`;
  await pg()`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'signed_out'
    where person_id = ${personId} and revoked_at is null`;
  // And codes minted but not yet exchanged, so none turns into a fresh connection afterwards.
  await pg()`delete from cohold.oauth_codes where person_id = ${personId} and used_at is null`;
  return rows.count;
}

export async function listSessions(personId: string): Promise<Session[]> {
  const rows = await pg()<Row[]>`
    select * from cohold.sessions
    where person_id = ${personId} and idle_until > now() and ends_at > now()
    order by seen_at desc`;
  return rows.map(fromRow);
}

/** Drops ended sessions, used-up codes and stale counters; the daily cron calls it. */
export async function sweep(): Promise<{ sessions: number; codes: number; limits: number }> {
  const sessions = await pg()`
    delete from cohold.sessions where idle_until < now() or ends_at < now()`;
  const codes = await pg()`delete from cohold.auth_codes where expires_at < now()`;
  const limits = await pg()`
    delete from cohold.rate_limits where reset_at < now() - interval '1 day'`;
  await pg()`delete from cohold.used_nonces where expires_at < now()`;
  await pg()`delete from cohold.oc_tokens where expires_at < now()`;
  return { sessions: sessions.count, codes: codes.count, limits: limits.count };
}

export function cookieFor(token: string, session: Session): string {
  const maxAge = Math.max(
    0,
    Math.floor(
      (Math.min(session.idleUntil.getTime(), session.endsAt.getTime()) - Date.now()) / 1000,
    ),
  );
  return `${COOKIE}=${token}; Path=/; Max-Age=${String(maxAge)}; HttpOnly; Secure; SameSite=Lax`;
}

export const CLEAR_COOKIE = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
