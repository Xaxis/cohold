/**
 * Connected apps in Postgres (web/db/migrations/0007_oauth.sql): the store behind oauth.ts, the
 * access check for /mcp, and the person's own list on /key.
 *
 * A suspended person's connections stop working at once (`people.suspended_at`, set from the
 * owner's desk), and signing them out everywhere revokes them.
 */
import "server-only";
import { lookup } from "node:dns/promises";

/** The longest a connection lives, refreshed or not. */
const GRANT_MAX_MS = 180 * 86_400_000;

import { audit } from "../audit";
import { take } from "../auth/limits";
import { ocSessionStatus } from "../auth/oc-ended";
import { randomId, sha256 } from "../crypto";
import { pg } from "../db";
import type { Sql } from "../sql";
import {
  ACCESS,
  type Client,
  type CodeRow,
  documentUrlProblem,
  isDocumentId,
  type NewClient,
  type OauthStore,
  type OcClaims,
  parseClientDocument,
  privateAddress,
  type Rotated,
  SCOPES,
  type Scope,
  type Tokens,
} from "./oauth";
import { scopeWhile } from "./rules";

const scopes = (s: string[]): Scope[] => s.filter((x): x is Scope => SCOPES.includes(x as Scope));
const ocOf = (r: {
  oc_rh: string | null;
  oc_aud: string | null;
  oc_iat: string | number | null;
}) =>
  r.oc_rh && r.oc_aud && r.oc_iat !== null
    ? { rh: r.oc_rh, aud: r.oc_aud, iat: Number(r.oc_iat) }
    : null;

export async function registerClient(c: NewClient, ipPrefix: string): Promise<void> {
  await pg()`insert into cohold.oauth_clients (id, name, redirect_uris, ip_prefix)
    values (${c.id}, ${c.name}, ${c.redirectUris}, ${ipPrefix})`;
}

export async function findClient(id: string | undefined): Promise<Client | undefined> {
  if (!id) return undefined;
  if (isDocumentId(id)) return documentClient(id);
  const [c] = await pg()<{ id: string; name: string; redirect_uris: string[] }[]>`
    select id, name, redirect_uris from cohold.oauth_clients where id = ${id}`;
  return c ? { id: c.id, name: c.name, redirectUris: c.redirect_uris } : undefined;
}

/** A metadata document read within this long is used again rather than fetched. */
const DOCUMENT_FRESH_SEC = 3600;
const DOCUMENT_MAX_BYTES = 10_240;

/**
 * The app whose client id is the URL of its metadata document: kept as an oauth_clients row (whose
 * created_at is then when the document was last read), so its codes and grants hang off it like a
 * registered app's. Undefined when the document can't be fetched or doesn't check out.
 */
async function documentClient(url: string): Promise<Client | undefined> {
  const [row] = await pg()<{ id: string; name: string; redirect_uris: string[] }[]>`
    select id, name, redirect_uris from cohold.oauth_clients
    where id = ${url} and created_at > now() - make_interval(secs => ${DOCUMENT_FRESH_SEC}::int)`;
  if (row) return { id: row.id, name: row.name, redirectUris: row.redirect_uris };
  const read = await fetchClientDocument(url);
  if (typeof read === "string") {
    console.warn("oauth client document refused", url, read);
    return undefined;
  }
  await pg()`insert into cohold.oauth_clients (id, name, redirect_uris)
    values (${read.id}, ${read.name}, ${read.redirectUris})
    on conflict (id) do update set name = excluded.name, redirect_uris = excluded.redirect_uris,
      created_at = now()`;
  return read;
}

/**
 * Fetches an app's metadata document, or says why not. Only a public host on the standard port,
 * never through a redirect, within five seconds and 10 KB, and at most 60 times an hour for any one
 * host, so the fetch can't be pointed at Cohold's neighbours or turned on a site as a flood.
 */
async function fetchClientDocument(url: string): Promise<Client | string> {
  const problem = documentUrlProblem(url);
  if (problem) return problem;
  const host = new URL(url).hostname;
  const addresses = await lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (addresses.length === 0) return "its host has no address";
  if (addresses.some((a) => privateAddress(a.address))) return "its host is not public";
  const room = await take([
    { name: "oauth-doc-host-h", who: host, limit: 60, windowSec: 3600 },
    { name: "oauth-doc-all-h", who: "all", limit: 2000, windowSec: 3600 },
  ]);
  if (!room.ok) return "too many fetches";
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: "error",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    return `the fetch failed: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (!res.ok || !res.body) return `it answered ${res.status}`;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.byteLength;
    if (size > DOCUMENT_MAX_BYTES) return "the document is too large";
    chunks.push(chunk);
  }
  let doc: unknown;
  try {
    doc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return "the document isn't JSON";
  }
  const parsed = parseClientDocument(url, doc);
  return parsed.ok ? parsed.client : parsed.message;
}

interface CodeDb {
  client_id: string;
  person_id: string;
  redirect_uri: string;
  challenge: string;
  scope: string[];
  resource: string | null;
  oc_rh: string | null;
  oc_aud: string | null;
  oc_iat: string | number | null;
  expires_at: Date;
  used_at: Date | null;
  grant_id: string | null;
}

const fromCode = (r: CodeDb): CodeRow => ({
  clientId: r.client_id,
  personId: r.person_id,
  redirectUri: r.redirect_uri,
  challenge: r.challenge,
  scope: scopes(r.scope),
  resource: r.resource,
  oc: ocOf(r),
  expiresAt: r.expires_at,
  grantId: r.grant_id,
});

async function insertTokens(tx: Sql, grantId: string, t: Tokens) {
  await tx`insert into cohold.oauth_tokens ${tx(
    [
      { hash: t.accessHash, grant_id: grantId, kind: "access", expires_at: t.accessExpires },
      { hash: t.refreshHash, grant_id: grantId, kind: "refresh", expires_at: t.refreshExpires },
    ],
    "hash",
    "grant_id",
    "kind",
    "expires_at",
  )}`;
}

async function revokeGrant(grantId: string, why: string): Promise<void> {
  await pg()`update cohold.oauth_grants set revoked_at = now(), revoked_why = ${why}
    where id = ${grantId} and revoked_at is null`;
}

export const oauthStore: OauthStore = {
  async saveCode(hash, c) {
    await pg()`insert into cohold.oauth_codes
      (hash, client_id, person_id, redirect_uri, challenge, scope, resource, oc_rh, oc_aud, oc_iat,
       expires_at)
      values (${hash}, ${c.clientId}, ${c.personId}, ${c.redirectUri}, ${c.challenge}, ${c.scope},
              ${c.resource}, ${c.oc?.rh ?? null}, ${c.oc?.aud ?? null}, ${c.oc?.iat ?? null},
              ${c.expiresAt})`;
  },

  async spendCode(hash) {
    const [fresh] = await pg()<CodeDb[]>`
      update cohold.oauth_codes set used_at = now() where hash = ${hash} and used_at is null
      returning *`;
    if (fresh) return { state: "fresh", code: fromCode(fresh) };
    const [spent] = await pg()<CodeDb[]>`select * from cohold.oauth_codes where hash = ${hash}`;
    return spent ? { state: "spent", code: fromCode(spent) } : undefined;
  },

  async grant(codeHash, c, t) {
    const id = `g_${randomId(16)}`;
    await pg().begin(async (tx) => {
      // One connection per person and app: connecting again replaces the old one.
      await tx`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'replaced'
        where person_id = ${c.personId} and client_id = ${c.clientId} and revoked_at is null`;
      await tx`insert into cohold.oauth_grants
        (id, client_id, person_id, scope, resource, oc_rh, oc_aud, oc_iat, used_at, redirect_uri)
        values (${id}, ${c.clientId}, ${c.personId}, ${c.scope}, ${c.resource},
                ${c.oc?.rh ?? null}, ${c.oc?.aud ?? null}, ${c.oc?.iat ?? null}, now(),
                (select redirect_uri from cohold.oauth_codes where hash = ${codeHash}))`;
      await tx`update cohold.oauth_codes set grant_id = ${id} where hash = ${codeHash}`;
      await insertTokens(tx, id, t);
    });
    return id;
  },

  async rotate(hash, clientId, t): Promise<Rotated> {
    return pg().begin(async (tx) => {
      const [r] = await tx<
        {
          grant_id: string;
          person_id: string;
          client_id: string;
          scope: string[];
          used_at: Date | null;
          expires_at: Date;
          revoked_at: Date | null;
          suspended: boolean;
          granted_at: Date;
        }[]
      >`select t.grant_id, g.person_id, g.client_id, g.scope, t.used_at, t.expires_at,
               g.revoked_at, p.suspended_at is not null as suspended, g.created_at as granted_at
          from cohold.oauth_tokens t
          join cohold.oauth_grants g on g.id = t.grant_id
          join cohold.people p on p.id = g.person_id
         where t.hash = ${hash} and t.kind = 'refresh'
         for update of t`;
      if (!r) return { kind: "unknown" };
      if (r.client_id !== clientId) return { kind: "wrong_client" };
      if (r.revoked_at) return { kind: "revoked" };
      if (r.used_at) return { kind: "spent", grantId: r.grant_id, personId: r.person_id };
      if (r.expires_at.getTime() <= Date.now()) return { kind: "expired" };
      if (r.suspended) {
        await tx`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'suspended'
          where id = ${r.grant_id}`;
        return { kind: "revoked" };
      }
      // A connection lasts at most half a year, however often it refreshes: a stolen refresh
      // token used quietly can't keep access forever.
      if (Date.now() - r.granted_at.getTime() > GRANT_MAX_MS) {
        await tx`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'expired'
          where id = ${r.grant_id}`;
        return { kind: "expired" };
      }
      // A spent refresh token is kept only long enough to catch its reuse, not for its whole life.
      await tx`update cohold.oauth_tokens set used_at = now(),
                 expires_at = least(expires_at, now() + interval '7 days') where hash = ${hash}`;
      await tx`update cohold.oauth_grants set used_at = now() where id = ${r.grant_id}`;
      await insertTokens(tx, r.grant_id, t);
      return { kind: "ok", grantId: r.grant_id, personId: r.person_id, scope: scopes(r.scope) };
    });
  },

  async tokenGrant(hash) {
    const [r] = await pg()<{ grant_id: string; client_id: string; person_id: string }[]>`
      select t.grant_id, g.client_id, g.person_id from cohold.oauth_tokens t
        join cohold.oauth_grants g on g.id = t.grant_id where t.hash = ${hash}`;
    return r ? { grantId: r.grant_id, clientId: r.client_id, personId: r.person_id } : undefined;
  },

  revokeGrant,

  async audit(action, personId, detail) {
    await audit({ actor: personId, action, detail });
  },
};

/** One app's connection to one person, as /mcp sees it. */
export interface Connection {
  grantId: string;
  clientId: string;
  clientName: string;
  personId: string;
  scope: Scope[];
}

/** Calls one connection may make in an hour. */
const CALLS_PER_HOUR = 600;

/**
 * The connection an access token belongs to, while it may still be used: the token is live, the
 * grant stands, the person isn't suspended, and (for a grant allowed from an orangecheck session)
 * orangecheck hasn't signed that session out. A suspension or such a sign-out ends the grant.
 */
export async function connectionFor(token: string): Promise<Connection | undefined | "slow_down"> {
  if (!ACCESS.test(token)) return undefined;
  const [r] = await pg()<
    {
      grant_id: string;
      client_id: string;
      client_name: string;
      person_id: string;
      scope: string[];
      used_at: Date | null;
      oc_rh: string | null;
      oc_aud: string | null;
      oc_iat: string | number | null;
      suspended: boolean;
    }[]
  >`select g.id as grant_id, g.client_id, c.name as client_name, g.person_id, g.scope, g.used_at,
           g.oc_rh, g.oc_aud, g.oc_iat, p.suspended_at is not null as suspended
      from cohold.oauth_tokens t
      join cohold.oauth_grants g on g.id = t.grant_id
      join cohold.oauth_clients c on c.id = g.client_id
      join cohold.people p on p.id = g.person_id
     where t.hash = ${sha256(token)} and t.kind = 'access' and t.expires_at > now()
       and g.revoked_at is null`;
  if (!r) return undefined;
  if (r.suspended) {
    await revokeGrant(r.grant_id, "suspended");
    await audit({
      actor: r.person_id,
      action: "oauth.ended",
      detail: { grant: r.grant_id, why: "suspended" },
    });
    return undefined;
  }
  const oc = ocOf(r);
  const ocStatus = oc ? await ocSessionStatus(oc as OcClaims) : "live";
  if (ocStatus === "revoked") {
    await revokeGrant(r.grant_id, "oc_signed_out");
    await audit({
      actor: r.person_id,
      action: "oauth.ended",
      detail: { grant: r.grant_id, why: "oc_signed_out" },
    });
    return undefined;
  }
  const room = await take([
    { name: "mcp-grant-h", who: r.grant_id, limit: CALLS_PER_HOUR, windowSec: 3600 },
  ]);
  if (!room.ok) return "slow_down";
  if (!r.used_at || Date.now() - r.used_at.getTime() > 60_000)
    await pg()`update cohold.oauth_grants set used_at = now() where id = ${r.grant_id}`;
  return {
    grantId: r.grant_id,
    clientId: r.client_id,
    clientName: r.client_name,
    personId: r.person_id,
    // While orangecheck's list of ended sessions can't be read, reads go on and nothing is
    // prepared or changed, as on the site.
    scope: scopeWhile(scopes(r.scope), ocStatus),
  };
}

export interface ConnectedApp {
  grantId: string;
  name: string;
  /** Where the app sends people back: its host, the one thing an app can't make up. */
  host: string;
  scope: Scope[];
  createdAt: Date;
  usedAt: Date | null;
}

/** The apps a person has connected, while their connection can still be used or renewed. */
export async function connectedApps(personId: string): Promise<ConnectedApp[]> {
  const rows = await pg()<
    {
      id: string;
      name: string;
      redirect_uris: string[];
      redirect_uri: string | null;
      scope: string[];
      created_at: Date;
      used_at: Date | null;
    }[]
  >`select g.id, c.name, c.redirect_uris, g.redirect_uri, g.scope, g.created_at, g.used_at
      from cohold.oauth_grants g join cohold.oauth_clients c on c.id = g.client_id
     where g.person_id = ${personId} and g.revoked_at is null
       and exists (select 1 from cohold.oauth_tokens t where t.grant_id = g.id and t.expires_at > now())
     order by coalesce(g.used_at, g.created_at) desc`;
  return rows.map((r) => ({
    grantId: r.id,
    name: r.name,
    host: hostOf(r.redirect_uri ?? r.redirect_uris[0] ?? ""),
    scope: scopes(r.scope),
    createdAt: r.created_at,
    usedAt: r.used_at,
  }));
}

export function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return "";
  }
}

/** Ends one of the person's own connections. False when there was none to end. */
export async function disconnect(personId: string, grantId: string): Promise<boolean> {
  const rows = await pg()`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'person'
    where id = ${grantId} and person_id = ${personId} and revoked_at is null returning id`;
  if (rows.count === 0) return false;
  await audit({
    actor: personId,
    action: "oauth.revoked",
    detail: { grant: grantId, by: "person" },
  });
  return true;
}

/**
 * Hourly: drops expired codes and tokens, connections that ended a month ago or can't be renewed,
 * and apps registered a day ago that nobody connected.
 */
export async function sweepOauth(): Promise<{
  codes: number;
  tokens: number;
  grants: number;
  clients: number;
}> {
  const codes =
    await pg()`delete from cohold.oauth_codes where expires_at < now() - interval '1 day'`;
  const tokens = await pg()`delete from cohold.oauth_tokens where expires_at < now()`;
  const grants = await pg()`delete from cohold.oauth_grants g
    where g.revoked_at < now() - interval '30 days'
       or (g.created_at < now() - interval '1 day'
           and not exists (select 1 from cohold.oauth_tokens t where t.grant_id = g.id))`;
  const clients = await pg()`delete from cohold.oauth_clients c
    where c.created_at < now() - interval '1 hour'
      and not exists (select 1 from cohold.oauth_grants g where g.client_id = c.id)
      and not exists (select 1 from cohold.oauth_codes k where k.client_id = c.id)`;
  return { codes: codes.count, tokens: tokens.count, grants: grants.count, clients: clients.count };
}
