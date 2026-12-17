/**
 * OAuth 2.1 for apps that connect to Cohold over MCP (/mcp). The rules are plain functions over a
 * store, so the tests run them without a database: registering an app (RFC 7591), checking an
 * authorization request, PKCE (S256 only), one-use codes, refresh tokens that rotate, revocation
 * (RFC 7009).
 *
 * Codes and tokens are random; only their SHA-256 is stored. A grant is one person's permission
 * for one app. A code or refresh token used a second time means someone else holds a copy, so the
 * grant ends, and every token it issued with it.
 *
 * Every app is public: it has no secret, because an app on someone's computer can't keep one.
 * PKCE binds each code to the app that asked for it instead.
 */
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { randomId, randomToken, safeEqual, sha256 } from "../crypto.ts";

export const SCOPES = ["read", "prepare", "owner"] as const;
export type Scope = (typeof SCOPES)[number];

/** What each scope lets an app do, as the consent screen says it. */
export const SCOPE_WORDS: Record<Scope, string> = {
  read: "Read your account, your ventures and drafts, records waiting for your signature, and any public venture.",
  prepare:
    "Create and edit your drafts, invite co-founders, and prepare records (a charter, a vote, a ballot, a result) for you to review and sign here.",
  owner:
    "Use Cohold's owner tools: counts for the whole site, finding a person, and signing a person out everywhere.",
};

/** Asked for nothing in particular, an app gets these. Owner tools are never given by default. */
export const DEFAULT_SCOPES: Scope[] = ["read", "prepare"];

export const CODE_TTL_MS = 5 * 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
/** A refresh token unused this long expires, and with it the connection. Each use renews it. */
export const REFRESH_TTL_MS = 30 * 24 * 3600_000;

export const CODE = /^cohold_ac_[A-Za-z0-9_-]{43}$/;
export const ACCESS = /^cohold_at_[A-Za-z0-9_-]{43}$/;
export const REFRESH = /^cohold_rt_[A-Za-z0-9_-]{43}$/;
const CLIENT_ID = /^c_[A-Za-z0-9]{20}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
/** An S256 challenge is the base64url of a SHA-256: always 43 characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

// ---------------------------------------------------------------------------------------------
// Redirect URIs
// ---------------------------------------------------------------------------------------------

const LOOPBACK = new Set(["localhost", "127.0.0.1"]);

/** Why a redirect URI can't be registered, or null when it can: https, or http on this computer. */
export function redirectProblem(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512)
    return "A redirect URI must be a URL of at most 512 characters.";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "A redirect URI must be an absolute URL.";
  }
  if (raw.includes("#")) return "A redirect URI can't have a fragment.";
  if (u.username || u.password) return "A redirect URI can't carry a user name or password.";
  // Never Cohold's own host: an app's redirect could then be made to land anywhere on the site.
  const own = (() => {
    try {
      return new URL(process.env.PUBLIC_ORIGIN ?? "https://cohold.space").hostname;
    } catch {
      return "cohold.space";
    }
  })();
  if (u.protocol === "https:" && (u.hostname === own || u.hostname.endsWith(`.${own}`)))
    return "A redirect URI can't point back at Cohold itself.";
  if (u.protocol === "https:" && u.hostname) return null;
  if (u.protocol === "http:" && LOOPBACK.has(u.hostname)) return null;
  return "A redirect URI must use https, or http on localhost or 127.0.0.1.";
}

/** The loopback URI without its port, or null when it isn't one. */
function portless(s: string): string | null {
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" || !LOOPBACK.has(u.hostname)) return null;
    u.port = "";
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Whether `asked` is one of the app's registered redirect URIs: exactly, or for a loopback URI on
 * any port, since an app on the person's computer picks a free port each time (RFC 8252 7.3).
 */
export function redirectAllowed(registered: readonly string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  const a = portless(asked);
  return a !== null && registered.some((r) => portless(r) === a);
}

// ---------------------------------------------------------------------------------------------
// Client ID metadata documents (draft-ietf-oauth-client-id-metadata-document)
// ---------------------------------------------------------------------------------------------
//
// An app may skip registration and use as its client id the https URL of a JSON document it
// publishes about itself: Claude (claude.ai/oauth/mcp-oauth-client-metadata), Claude Code and
// ChatGPT (chatgpt.com/oauth/client.json) all do. Cohold fetches the document and holds the app
// to the redirect URIs it lists, so the app's name and where it sends people back are vouched for
// by the host that serves the document, not just claimed in a registration.

/** Whether a client id names a metadata document rather than a registration. */
export const isDocumentId = (id: string | undefined): id is string =>
  typeof id === "string" && id.startsWith("https://");

/** Why a client id can't be a metadata document's URL, or null when it can. */
export function documentUrlProblem(raw: string): string | null {
  if (raw.length > 512) return "A client id URL must be at most 512 characters.";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "A client id URL must be an absolute URL.";
  }
  if (u.protocol !== "https:") return "A client id URL must use https.";
  if (u.username || u.password || raw.includes("#") || u.search)
    return "A client id URL can't carry a user name, a password, a query or a fragment.";
  // Only the standard port, and a name rather than an address: Cohold fetches this URL, so it must
  // not be a way to reach a machine by number or a service on some other port.
  if (u.port) return "A client id URL must use the standard https port.";
  if (isIP(u.hostname.replace(/^\[|\]$/g, "")) || !u.hostname.includes("."))
    return "A client id URL must name a public host.";
  if (u.pathname === "/" || /\/\.\.?(\/|$)/.test(u.pathname))
    return "A client id URL must have a path, without . or .. segments.";
  if (u.href !== raw) return "A client id URL must be written in its plain form.";
  return null;
}

/** Whether an address is one Cohold must never fetch from: private, local or reserved. */
export function privateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped?.[1]) return privateAddress(mapped[1]);
    return (
      s === "::" ||
      s === "::1" ||
      /^f[cd]/.test(s) ||
      /^fe[89ab]/.test(s) ||
      s.startsWith("ff") ||
      s.startsWith("64:ff9b:") ||
      s.startsWith("2001:db8:")
    );
  }
  return true;
}

/**
 * An app's metadata document, checked: it must name itself by the URL it was fetched from and list
 * redirect URIs Cohold would accept at registration. A document that insists on a shared secret is
 * refused; any other app is treated as public, bound to its codes by PKCE.
 */
export function parseClientDocument(url: string, doc: unknown): Registration {
  const bad = (message: string): Registration => ({
    ok: false,
    error: "invalid_client_metadata",
    message,
  });
  if (!doc || typeof doc !== "object" || Array.isArray(doc))
    return bad("The app's document isn't a JSON object.");
  const d = doc as Record<string, unknown>;
  if (d.client_id !== url) return bad("The app's document names a different client id.");
  const method = d.token_endpoint_auth_method;
  const methods = Array.isArray(d.token_endpoint_auth_methods_supported)
    ? d.token_endpoint_auth_methods_supported
    : [];
  if (typeof method === "string" && method.startsWith("client_secret") && !methods.includes("none"))
    return bad("The app wants a shared secret, which a metadata document can't have.");
  const uris = d.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10)
    return {
      ok: false,
      error: "invalid_redirect_uri",
      message: "The app's document must list between 1 and 10 redirect URIs.",
    };
  for (const u of uris) {
    const problem = redirectProblem(u);
    if (problem) return { ok: false, error: "invalid_redirect_uri", message: problem };
  }
  if (Array.isArray(d.response_types) && !d.response_types.includes("code"))
    return bad("The app's document doesn't use the code response type.");
  if (Array.isArray(d.grant_types) && !d.grant_types.includes("authorization_code"))
    return bad("The app's document doesn't use the authorization code grant.");
  const host = new URL(url).hostname;
  return {
    ok: true,
    client: {
      id: url,
      name: d.client_name === undefined ? host : cleanName(d.client_name),
      redirectUris: [...new Set(uris as string[])],
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Registration (RFC 7591)
// ---------------------------------------------------------------------------------------------

export interface NewClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export type Registration =
  | { ok: true; client: NewClient }
  | { ok: false; error: "invalid_redirect_uri" | "invalid_client_metadata"; message: string };

/** An app's display name: printable, one line, at most 80 characters. */
export function cleanName(raw: unknown): string {
  const s =
    typeof raw === "string"
      ? raw
          .replace(/[\p{Cc}\p{Cf}]/gu, "")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  return s.slice(0, 80) || "An unnamed app";
}

export function parseRegistration(body: unknown): Registration {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { ok: false, error: "invalid_client_metadata", message: "Send a JSON object." };
  const b = body as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > 5 ||
    uris.reduce((n: number, x: unknown) => n + (typeof x === "string" ? x.length : 0), 0) > 2048
  )
    return {
      ok: false,
      error: "invalid_redirect_uri",
      message: "Register between 1 and 5 redirect URIs, at most 2,048 characters in all.",
    };
  for (const u of uris) {
    const problem = redirectProblem(u);
    if (problem) return { ok: false, error: "invalid_redirect_uri", message: problem };
  }
  const grants = b.grant_types;
  if (
    grants !== undefined &&
    (!Array.isArray(grants) ||
      !grants.every((g) => g === "authorization_code" || g === "refresh_token"))
  )
    return {
      ok: false,
      error: "invalid_client_metadata",
      message: "Only authorization_code and refresh_token grants are offered.",
    };
  const types = b.response_types;
  if (types !== undefined && (!Array.isArray(types) || !types.every((t) => t === "code")))
    return {
      ok: false,
      error: "invalid_client_metadata",
      message: "Only the code response type is offered.",
    };
  return {
    ok: true,
    client: {
      id: `c_${randomId(20)}`,
      name: cleanName(b.client_name),
      redirectUris: [...new Set(uris as string[])],
    },
  };
}

/** What the registration endpoint answers: the app is always public, whatever it asked for. */
export function registrationAnswer(c: NewClient, issuedAt: Date) {
  return {
    client_id: c.id,
    client_id_issued_at: Math.floor(issuedAt.getTime() / 1000),
    client_name: c.name,
    redirect_uris: c.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

// ---------------------------------------------------------------------------------------------
// The authorization request
// ---------------------------------------------------------------------------------------------

export interface Client {
  id: string;
  name: string;
  redirectUris: string[];
}

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  challenge: string;
  scope: Scope[];
  state: string | null;
  resource: string | null;
}

export type AuthorizeCheck =
  | { ok: true; req: AuthorizeRequest }
  /** Shown on the page: there is no redirect URI the app has proven it owns. */
  | { ok: false; redirect: null; message: string }
  /** Sent back to the app, as OAuth says (RFC 6749 4.1.2.1). */
  | { ok: false; redirect: string; message: string };

export type Params = Record<string, string | undefined>;

/** The scopes asked for, as a list Cohold knows. Unknown ones are dropped; none means the default. */
export function scopesAsked(raw: string | undefined): Scope[] {
  const asked = (raw ?? "").split(/\s+/).filter((s): s is Scope => SCOPES.includes(s as Scope));
  return asked.length ? [...new Set(asked)] : [...DEFAULT_SCOPES];
}

/** The MCP endpoint this server protects, and the forms of it an app may name as the resource. */
export const resourceOf = (origin: string) => `${origin}/mcp`;
const resourceOk = (r: string, origin: string) =>
  [resourceOf(origin), `${resourceOf(origin)}/`, origin, `${origin}/`].includes(r);

export function checkAuthorize(
  p: Params,
  client: Client | undefined,
  origin: string,
): AuthorizeCheck {
  if (isDocumentId(p.client_id) && (!client || client.id !== p.client_id))
    return {
      ok: false,
      redirect: null,
      message: `Cohold couldn't read this app's details at ${p.client_id}. Try again in a minute; if it keeps happening, remove the connection in the app and add it again.`,
    };
  if (!p.client_id || !(CLIENT_ID.test(p.client_id) || isDocumentId(p.client_id)) || !client)
    return {
      ok: false,
      redirect: null,
      message:
        "This app isn't registered with Cohold. Remove the connection in the app and add it again.",
    };
  const redirectUri = p.redirect_uri;
  if (!redirectUri || !redirectAllowed(client.redirectUris, redirectUri))
    return {
      ok: false,
      redirect: null,
      message:
        "This app asked to send you back somewhere it never registered, so Cohold won't send you there.",
    };
  const state = p.state ?? null;
  const fail = (error: string, message: string): AuthorizeCheck => ({
    ok: false,
    redirect: answerUrl(redirectUri, origin, { error, error_description: message, state }),
    message,
  });
  if (state !== null && state.length > 2048) return fail("invalid_request", "state is too long.");
  if (p.response_type !== "code")
    return fail("unsupported_response_type", "Only response_type=code is offered.");
  if (!p.code_challenge) return fail("invalid_request", "PKCE is required: send code_challenge.");
  if (p.code_challenge_method !== "S256")
    return fail("invalid_request", "Only the S256 code_challenge_method is accepted.");
  if (!CHALLENGE.test(p.code_challenge))
    return fail("invalid_request", "code_challenge must be a base64url SHA-256.");
  const resource = p.resource ?? null;
  if (resource !== null && !resourceOk(resource, origin))
    return fail("invalid_target", `The only resource here is ${resourceOf(origin)}.`);
  return {
    ok: true,
    req: {
      clientId: client.id,
      redirectUri,
      challenge: p.code_challenge,
      scope: scopesAsked(p.scope),
      state,
      resource: resource === null ? null : resourceOf(origin),
    },
  };
}

/** The URL that takes the person back to the app, with an answer and this issuer (RFC 9207). */
export function answerUrl(
  redirectUri: string,
  origin: string,
  answer: Record<string, string | null>,
): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(answer)) if (v !== null) u.searchParams.set(k, v);
  u.searchParams.set("iss", origin);
  return u.href;
}

/**
 * The scopes a person grants: what the app asked for, less the owner tools unless the person is
 * Cohold's owner and ticked the box for them.
 */
export function scopesGranted(asked: Scope[], owner: { is: boolean; ticked: boolean }): Scope[] {
  return asked.filter((s) => s !== "owner" || (owner.is && owner.ticked));
}

/**
 * An authorization request as a same-site path whose query has only letters, digits, `_`, `.`,
 * `-` and `%`, so it survives the sign-in page's `next` check and comes back unchanged.
 */
export function authorizePath(p: Params): string {
  const enc = (s: string) =>
    encodeURIComponent(s).replace(
      /[!'()*~]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const q = Object.entries(p)
    .filter((e): e is [string, string] => typeof e[1] === "string")
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .join("&");
  return `/oauth/authorize${q ? `?${q}` : ""}`;
}

// ---------------------------------------------------------------------------------------------
// PKCE
// ---------------------------------------------------------------------------------------------

export const challengeOf = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

export function pkceOk(verifier: unknown, challenge: string): boolean {
  return (
    typeof verifier === "string" &&
    VERIFIER.test(verifier) &&
    safeEqual(challengeOf(verifier), challenge)
  );
}

// ---------------------------------------------------------------------------------------------
// Codes, tokens and the store
// ---------------------------------------------------------------------------------------------

export interface OcClaims {
  rh: string;
  aud: string;
  iat: number;
}

export interface CodeRow {
  clientId: string;
  personId: string;
  redirectUri: string;
  challenge: string;
  scope: Scope[];
  resource: string | null;
  oc: OcClaims | null;
  expiresAt: Date;
  /** The grant this code made, once used. */
  grantId: string | null;
}

export interface Tokens {
  access: string;
  refresh: string;
  accessHash: string;
  refreshHash: string;
  accessExpires: Date;
  refreshExpires: Date;
}

export function newTokens(now: number): Tokens {
  const access = `cohold_at_${randomToken(32)}`;
  const refresh = `cohold_rt_${randomToken(32)}`;
  return {
    access,
    refresh,
    accessHash: sha256(access),
    refreshHash: sha256(refresh),
    accessExpires: new Date(now + ACCESS_TTL_MS),
    refreshExpires: new Date(now + REFRESH_TTL_MS),
  };
}

export type Rotated =
  | { kind: "ok"; grantId: string; personId: string; scope: Scope[] }
  /** Spent before: someone else has a copy. */
  | { kind: "spent"; grantId: string; personId: string }
  | { kind: "unknown" | "wrong_client" | "expired" | "revoked" };

/**
 * Where codes, grants and tokens live. The one-use rules rest on it: `spendCode` and `rotate` must
 * each mark what they spend in the same step that reads it, so two requests can't both spend it.
 */
export interface OauthStore {
  saveCode(hash: string, code: CodeRow): Promise<void>;
  /** Marks a code used. "fresh" the first time only; "spent" every time after. */
  spendCode(hash: string): Promise<{ state: "fresh" | "spent"; code: CodeRow } | undefined>;
  /** A grant from a fresh code, with its first tokens. Ends the person's older grants to this app. */
  grant(codeHash: string, code: CodeRow, tokens: Tokens): Promise<string>;
  /** Spends a refresh token issued to `clientId` and stores the next pair, in one step. */
  rotate(refreshHash: string, clientId: string, tokens: Tokens): Promise<Rotated>;
  /** The grant a token of either kind belongs to. */
  tokenGrant(
    hash: string,
  ): Promise<{ grantId: string; clientId: string; personId: string } | undefined>;
  revokeGrant(grantId: string, why: string): Promise<void>;
  audit(action: string, personId: string | null, detail: Record<string, unknown>): Promise<void>;
}

/** Makes a code for an allowed request and answers where to send the person. */
export async function allow(
  store: OauthStore,
  req: AuthorizeRequest,
  who: { personId: string; oc: OcClaims | null },
  scope: Scope[],
  origin: string,
  now = Date.now(),
): Promise<string> {
  const code = `cohold_ac_${randomToken(32)}`;
  await store.saveCode(sha256(code), {
    clientId: req.clientId,
    personId: who.personId,
    redirectUri: req.redirectUri,
    challenge: req.challenge,
    scope,
    resource: req.resource,
    oc: who.oc,
    expiresAt: new Date(now + CODE_TTL_MS),
    grantId: null,
  });
  await store.audit("oauth.allowed", who.personId, { client: req.clientId, scope });
  return answerUrl(req.redirectUri, origin, { code, state: req.state });
}

export async function deny(
  store: OauthStore,
  req: AuthorizeRequest,
  personId: string,
  origin: string,
): Promise<string> {
  await store.audit("oauth.denied", personId, { client: req.clientId });
  return answerUrl(req.redirectUri, origin, {
    error: "access_denied",
    error_description: "The person said no.",
    state: req.state,
  });
}

export interface Answer {
  status: number;
  body: Record<string, unknown>;
}

const oauthError = (status: number, error: string, description: string): Answer => ({
  status,
  body: { error, error_description: description },
});

function tokenAnswer(t: Tokens, scope: Scope[], now: number): Answer {
  return {
    status: 200,
    body: {
      access_token: t.access,
      token_type: "Bearer",
      expires_in: Math.round((t.accessExpires.getTime() - now) / 1000),
      refresh_token: t.refresh,
      scope: scope.join(" "),
    },
  };
}

/** The token endpoint: a code and its verifier, or a refresh token, for a new pair of tokens. */
export async function token(form: Params, store: OauthStore, now = Date.now()): Promise<Answer> {
  const clientId = form.client_id;
  if (form.grant_type === "authorization_code") {
    const { code, code_verifier: verifier, redirect_uri: redirectUri } = form;
    if (!code || !verifier || !redirectUri || !clientId)
      return oauthError(
        400,
        "invalid_request",
        "Send code, code_verifier, redirect_uri and client_id.",
      );
    if (!CODE.test(code)) return oauthError(400, "invalid_grant", "That code isn't one of ours.");
    const hash = sha256(code);
    const used = await store.spendCode(hash);
    if (!used) return oauthError(400, "invalid_grant", "That code isn't one of ours.");
    const c = used.code;
    if (used.state === "spent") {
      if (c.grantId) {
        await store.revokeGrant(c.grantId, "code_reused");
        await store.audit("oauth.code_reused", c.personId, {
          client: c.clientId,
          grant: c.grantId,
        });
      }
      return oauthError(400, "invalid_grant", "That code was already used.");
    }
    if (c.expiresAt.getTime() <= now)
      return oauthError(400, "invalid_grant", "That code has expired. Start again.");
    if (c.clientId !== clientId)
      return oauthError(400, "invalid_grant", "That code was issued to another app.");
    if (c.redirectUri !== redirectUri)
      return oauthError(
        400,
        "invalid_grant",
        "redirect_uri differs from the authorization request.",
      );
    if (!pkceOk(verifier, c.challenge))
      return oauthError(400, "invalid_grant", "code_verifier doesn't match the code_challenge.");
    const t = newTokens(now);
    const grantId = await store.grant(hash, c, t);
    await store.audit("oauth.granted", c.personId, {
      client: c.clientId,
      grant: grantId,
      scope: c.scope,
    });
    return tokenAnswer(t, c.scope, now);
  }
  if (form.grant_type === "refresh_token") {
    const refresh = form.refresh_token;
    if (!refresh || !clientId)
      return oauthError(400, "invalid_request", "Send refresh_token and client_id.");
    if (!REFRESH.test(refresh))
      return oauthError(400, "invalid_grant", "That refresh token isn't one of ours.");
    const t = newTokens(now);
    const r = await store.rotate(sha256(refresh), clientId, t);
    if (r.kind === "ok") {
      await store.audit("oauth.refreshed", r.personId, { client: clientId, grant: r.grantId });
      return tokenAnswer(t, r.scope, now);
    }
    if (r.kind === "spent") {
      await store.revokeGrant(r.grantId, "refresh_reused");
      await store.audit("oauth.refresh_reused", r.personId, {
        client: clientId,
        grant: r.grantId,
      });
      return oauthError(
        400,
        "invalid_grant",
        "That refresh token was already used, so this connection has ended. Connect again.",
      );
    }
    return oauthError(
      400,
      "invalid_grant",
      r.kind === "expired"
        ? "That refresh token has expired. Connect again."
        : "That refresh token doesn't work any more. Connect again.",
    );
  }
  return oauthError(
    400,
    "unsupported_grant_type",
    "Use grant_type authorization_code or refresh_token.",
  );
}

/**
 * The revocation endpoint (RFC 7009). Either kind of token ends its whole grant. It always answers
 * 200, so it says nothing about which tokens exist; a token named with another app's id is left.
 */
export async function revoke(form: Params, store: OauthStore): Promise<Answer> {
  const t = form.token;
  if (!t) return oauthError(400, "invalid_request", "Send the token to revoke.");
  if (ACCESS.test(t) || REFRESH.test(t)) {
    const g = await store.tokenGrant(sha256(t));
    if (g && (!form.client_id || form.client_id === g.clientId)) {
      await store.revokeGrant(g.grantId, "app_revoked");
      await store.audit("oauth.revoked", g.personId, { client: g.clientId, grant: g.grantId });
    }
  }
  return { status: 200, body: {} };
}
