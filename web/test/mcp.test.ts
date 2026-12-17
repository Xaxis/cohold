import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { safeNext } from "../lib/next.ts";
import { sha256 } from "../server/crypto.ts";
import { handleMcp, readForm, serverMetadata } from "../server/mcp/http.ts";
import {
  type AuthorizeRequest,
  allow,
  authorizePath,
  CODE_TTL_MS,
  type CodeRow,
  challengeOf,
  checkAuthorize,
  documentUrlProblem,
  isDocumentId,
  type OauthStore,
  parseClientDocument,
  parseRegistration,
  pkceOk,
  privateAddress,
  redirectAllowed,
  redirectProblem,
  revoke,
  type Scope,
  scopesAsked as scopesAskedFor,
  scopesGranted,
  type Tokens,
  token,
} from "../server/mcp/oauth.ts";
import { isOwner } from "../server/mcp/owner.ts";

const ORIGIN = "https://cohold.space";
const CLIENT = {
  id: "c_abcdefghijklmnopqrst",
  name: "Test app",
  redirectUris: ["https://app.example/cb"],
};
// RFC 7636 appendix B.
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** The store's rules in memory: a code and a refresh token are each spent once, in one step. */
function memory(clock: () => number) {
  const codes = new Map<string, CodeRow & { used: boolean }>();
  const grants = new Map<
    string,
    { clientId: string; personId: string; scope: Scope[]; revoked: string | null }
  >();
  const tokens = new Map<
    string,
    { grantId: string; kind: "access" | "refresh"; expires: Date; used: boolean }
  >();
  const audits: string[] = [];
  let n = 0;
  const add = (grantId: string, t: Tokens) => {
    tokens.set(t.accessHash, { grantId, kind: "access", expires: t.accessExpires, used: false });
    tokens.set(t.refreshHash, { grantId, kind: "refresh", expires: t.refreshExpires, used: false });
  };
  const store: OauthStore = {
    async saveCode(hash, c) {
      codes.set(hash, { ...c, used: false });
    },
    async spendCode(hash) {
      const c = codes.get(hash);
      if (!c) return undefined;
      if (c.used) return { state: "spent", code: c };
      c.used = true;
      return { state: "fresh", code: c };
    },
    async grant(codeHash, c, t) {
      const id = `g_${String(++n)}`;
      for (const g of grants.values())
        if (g.personId === c.personId && g.clientId === c.clientId && !g.revoked)
          g.revoked = "replaced";
      grants.set(id, { clientId: c.clientId, personId: c.personId, scope: c.scope, revoked: null });
      const code = codes.get(codeHash);
      if (code) code.grantId = id;
      add(id, t);
      return id;
    },
    async rotate(hash, clientId, t) {
      const tk = tokens.get(hash);
      if (tk?.kind !== "refresh") return { kind: "unknown" };
      const g = grants.get(tk.grantId);
      if (!g) return { kind: "unknown" };
      if (g.clientId !== clientId) return { kind: "wrong_client" };
      if (g.revoked) return { kind: "revoked" };
      if (tk.used) return { kind: "spent", grantId: tk.grantId, personId: g.personId };
      if (tk.expires.getTime() <= clock()) return { kind: "expired" };
      tk.used = true;
      add(tk.grantId, t);
      return { kind: "ok", grantId: tk.grantId, personId: g.personId, scope: g.scope };
    },
    async tokenGrant(hash) {
      const tk = tokens.get(hash);
      const g = tk && grants.get(tk.grantId);
      return tk && g
        ? { grantId: tk.grantId, clientId: g.clientId, personId: g.personId }
        : undefined;
    },
    async revokeGrant(id, why) {
      const g = grants.get(id);
      if (g && !g.revoked) g.revoked = why;
    },
    async audit(action) {
      audits.push(action);
    },
  };
  /** Whether an access token would still open /mcp: live, and its grant standing. */
  const works = (access: string) => {
    const tk = tokens.get(sha256(access));
    const g = tk && grants.get(tk.grantId);
    return !!tk && !!g && !g.revoked && tk.expires.getTime() > clock();
  };
  return { store, grants, audits, works };
}

const REQ: AuthorizeRequest = {
  clientId: CLIENT.id,
  redirectUri: "https://app.example/cb",
  challenge: CHALLENGE,
  scope: ["read", "prepare"],
  state: "xyz",
  resource: `${ORIGIN}/mcp`,
};

/** Allows REQ at `now` and returns the code the app would receive. */
async function codeFor(store: OauthStore, now: number): Promise<string> {
  const url = new URL(
    await allow(store, REQ, { personId: "p_test", oc: null }, REQ.scope, ORIGIN, now),
  );
  assert.equal(url.origin + url.pathname, REQ.redirectUri);
  assert.equal(url.searchParams.get("state"), "xyz");
  assert.equal(url.searchParams.get("iss"), ORIGIN);
  const code = url.searchParams.get("code");
  assert.ok(code);
  return code;
}

const exchange = (
  store: OauthStore,
  code: string,
  now: number,
  over: Record<string, string> = {},
) =>
  token(
    {
      grant_type: "authorization_code",
      code,
      code_verifier: VERIFIER,
      redirect_uri: REQ.redirectUri,
      client_id: CLIENT.id,
      ...over,
    },
    store,
    now,
  );

test("PKCE: S256 of the verifier must equal the challenge", () => {
  assert.equal(challengeOf(VERIFIER), CHALLENGE);
  assert.equal(pkceOk(VERIFIER, CHALLENGE), true);
  assert.equal(pkceOk(`${VERIFIER.slice(0, -1)}A`, CHALLENGE), false);
  // Too short to be a verifier at all, and the challenge itself is not a verifier for itself.
  assert.equal(pkceOk("short", challengeOf("short")), false);
  assert.equal(pkceOk(undefined, CHALLENGE), false);
  assert.equal(pkceOk(CHALLENGE, CHALLENGE), false);
});

test("the authorization request needs PKCE S256 and a registered redirect URI", () => {
  const p = {
    response_type: "code",
    client_id: CLIENT.id,
    redirect_uri: "https://app.example/cb",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "s1",
  };
  const ok = checkAuthorize(p, CLIENT, ORIGIN);
  assert.ok(ok.ok);
  assert.deepEqual(ok.req.scope, ["read", "prepare"]);

  // No redirect URI the app proved it owns: shown on the page, never sent anywhere.
  for (const bad of [
    checkAuthorize(p, undefined, ORIGIN),
    checkAuthorize({ ...p, redirect_uri: "https://evil.example/cb" }, CLIENT, ORIGIN),
    checkAuthorize({ ...p, redirect_uri: undefined }, CLIENT, ORIGIN),
  ]) {
    assert.equal(bad.ok, false);
    assert.equal(!bad.ok && bad.redirect, null);
  }

  // Everything else goes back to the app as an OAuth error, with its state and our issuer.
  const back = (q: Record<string, string | undefined>) => {
    const r = checkAuthorize(q, CLIENT, ORIGIN);
    assert.ok(!r.ok && r.redirect);
    const u = new URL(r.redirect);
    assert.equal(u.searchParams.get("state"), "s1");
    assert.equal(u.searchParams.get("iss"), ORIGIN);
    return u.searchParams.get("error");
  };
  assert.equal(back({ ...p, code_challenge: undefined }), "invalid_request");
  assert.equal(back({ ...p, code_challenge_method: "plain" }), "invalid_request");
  assert.equal(back({ ...p, code_challenge_method: undefined }), "invalid_request");
  assert.equal(back({ ...p, response_type: "token" }), "unsupported_response_type");
  assert.equal(back({ ...p, resource: "https://other.example/mcp" }), "invalid_target");
  assert.ok(checkAuthorize({ ...p, resource: `${ORIGIN}/mcp` }, CLIENT, ORIGIN).ok);
});

test("redirect URIs: https, or http on localhost or 127.0.0.1, with no fragment", () => {
  for (const good of [
    "https://claude.ai/api/mcp/auth_callback",
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "http://localhost:33418/callback",
    "http://127.0.0.1/cb",
  ])
    assert.equal(redirectProblem(good), null, good);
  for (const bad of [
    "http://example.com/cb",
    "http://localhost.evil.com/cb",
    "http://127.0.0.1.nip.io/cb",
    "https://app.example/cb#frag",
    "https://user:pw@app.example/cb",
    "cursor://anything",
    "javascript:alert(1)",
    "/relative",
    "",
    42,
  ])
    assert.notEqual(redirectProblem(bad), null, String(bad));
  // A loopback URI may come back on any port (RFC 8252); anything else must match exactly.
  assert.equal(
    redirectAllowed(["http://localhost:1/callback"], "http://localhost:5555/callback"),
    true,
  );
  assert.equal(
    redirectAllowed(["http://localhost:1/callback"], "http://localhost:5555/other"),
    false,
  );
  assert.equal(
    redirectAllowed(["http://localhost:1/callback"], "http://127.0.0.1:1/callback"),
    false,
  );
  assert.equal(redirectAllowed(["https://app.example/cb"], "https://app.example/cb/"), false);
  assert.equal(redirectAllowed(["https://app.example/cb"], "https://app.example:8443/cb"), false);
});

test("registration takes only valid redirect URIs and makes a public client", () => {
  assert.equal(parseRegistration({}).ok, false);
  assert.equal(parseRegistration({ redirect_uris: [] }).ok, false);
  assert.equal(parseRegistration({ redirect_uris: ["http://evil.example/cb"] }).ok, false);
  assert.equal(
    parseRegistration({
      redirect_uris: Array.from({ length: 11 }, (_, i) => `https://a.example/${String(i)}`),
    }).ok,
    false,
  );
  assert.equal(
    parseRegistration({
      redirect_uris: ["https://a.example/cb"],
      grant_types: ["client_credentials"],
    }).ok,
    false,
  );
  const r = parseRegistration({
    redirect_uris: ["https://a.example/cb", "https://a.example/cb"],
    client_name: "  Claude\u0000‮  Desktop  ",
    token_endpoint_auth_method: "client_secret_basic",
  });
  assert.ok(r.ok);
  assert.match(r.client.id, /^c_[A-Za-z0-9]{20}$/);
  assert.equal(r.client.name, "Claude Desktop");
  assert.deepEqual(r.client.redirectUris, ["https://a.example/cb"]);
});

// The documents Claude, Claude Code and ChatGPT publish, as fetched on 2026-12-16.
const CLAUDE_DOC = {
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  client_name: "Claude",
  client_uri: "https://claude.ai",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  grant_types: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};
const CLAUDE_CODE_DOC = {
  client_id: "https://claude.ai/oauth/claude-code-client-metadata",
  client_name: "Claude Code",
  client_uri: "https://claude.ai",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};
const CHATGPT_DOC = {
  client_id: "https://chatgpt.com/oauth/client.json",
  client_uri: "https://chatgpt.com/",
  redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  client_name: "ChatGPT",
  token_endpoint_auth_method: "private_key_jwt",
  token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
  grant_types: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  response_types: ["code"],
};

test("a client id may be the https URL of a public host's metadata document", () => {
  for (const d of [CLAUDE_DOC, CLAUDE_CODE_DOC, CHATGPT_DOC]) {
    assert.equal(isDocumentId(d.client_id), true);
    assert.equal(documentUrlProblem(d.client_id), null, d.client_id);
  }
  assert.equal(isDocumentId(CLIENT.id), false);
  for (const bad of [
    "http://claude.ai/oauth/x",
    "https://claude.ai/",
    "https://claude.ai",
    "https://claude.ai:8443/oauth/x",
    "https://127.0.0.1/oauth/x",
    "https://[::1]/oauth/x",
    "https://localhost/oauth/x",
    "https://claude.ai/oauth/x?y=1",
    "https://claude.ai/oauth/x#y",
    "https://u:p@claude.ai/oauth/x",
    "https://claude.ai/a/../b",
    "https://CLAUDE.ai/oauth/x",
    `https://a.example/${"x".repeat(520)}`,
  ])
    assert.notEqual(documentUrlProblem(bad), null, bad);
  // Cohold never fetches from an address on a private, local or reserved network.
  for (const ip of [
    "10.1.2.3",
    "127.0.0.1",
    "169.254.169.254",
    "172.20.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "not an ip",
  ])
    assert.equal(privateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "104.18.32.47", "172.32.0.1", "2606:4700::6810:84e5"])
    assert.equal(privateAddress(ip), false, ip);
});

test("a metadata document must name itself and list acceptable redirect URIs", () => {
  const claude = parseClientDocument(CLAUDE_DOC.client_id, CLAUDE_DOC);
  assert.ok(claude.ok);
  assert.deepEqual(claude.client, {
    id: CLAUDE_DOC.client_id,
    name: "Claude",
    redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
  });
  // ChatGPT prefers a signed assertion but also works as a public client, which Cohold treats it as.
  const chatgpt = parseClientDocument(CHATGPT_DOC.client_id, CHATGPT_DOC);
  assert.ok(chatgpt.ok);
  assert.equal(chatgpt.client.name, "ChatGPT");
  const code = parseClientDocument(CLAUDE_CODE_DOC.client_id, CLAUDE_CODE_DOC);
  assert.ok(code.ok);

  const url = CLAUDE_DOC.client_id;
  for (const bad of [
    null,
    [],
    { ...CLAUDE_DOC, client_id: "https://evil.example/oauth/x" },
    { ...CLAUDE_DOC, client_id: undefined },
    { ...CLAUDE_DOC, redirect_uris: [] },
    { ...CLAUDE_DOC, redirect_uris: ["http://evil.example/cb"] },
    { ...CLAUDE_DOC, redirect_uris: ["https://cohold.space/anywhere"] },
    { ...CLAUDE_DOC, token_endpoint_auth_method: "client_secret_basic" },
    { ...CLAUDE_DOC, response_types: ["token"] },
    { ...CLAUDE_DOC, grant_types: ["client_credentials"] },
  ])
    assert.equal(parseClientDocument(url, bad).ok, false, JSON.stringify(bad));
  // No name of its own: the host that serves the document stands in.
  const nameless = parseClientDocument(url, { ...CLAUDE_DOC, client_name: undefined });
  assert.ok(nameless.ok);
  assert.equal(nameless.client.name, "claude.ai");

  // Claude Code comes back on whatever port it opened; a document that couldn't be read is said so.
  assert.ok(code.ok);
  const p = {
    response_type: "code",
    client_id: CLAUDE_CODE_DOC.client_id,
    redirect_uri: "http://localhost:3118/callback",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    resource: `${ORIGIN}/mcp`,
  };
  assert.ok(checkAuthorize(p, code.client, ORIGIN).ok);
  assert.equal(
    checkAuthorize({ ...p, redirect_uri: "http://localhost:3118/elsewhere" }, code.client, ORIGIN)
      .ok,
    false,
  );
  const unread = checkAuthorize(p, undefined, ORIGIN);
  assert.ok(!unread.ok && unread.redirect === null);
  assert.match(unread.message, /couldn't read this app's details/);
  // A document client never stands in for a different client id.
  assert.equal(
    checkAuthorize({ ...p, client_id: CLAUDE_DOC.client_id }, code.client, ORIGIN).ok,
    false,
  );
  assert.equal(serverMetadata(ORIGIN).client_id_metadata_document_supported, true);
  assert.ok(serverMetadata(ORIGIN).scopes_supported.includes("offline_access"));
  assert.deepEqual(scopesAskedFor("read prepare owner offline_access"), [
    "read",
    "prepare",
    "owner",
  ]);
});

test("a code works once: a second use fails and ends the connection it made", async () => {
  const now = 1_800_000_000_000;
  const m = memory(() => now);
  const code = await codeFor(m.store, now);
  const first = await exchange(m.store, code, now);
  assert.equal(first.status, 200);
  const access = String(first.body.access_token);
  assert.match(access, /^cohold_at_/);
  assert.equal(first.body.token_type, "Bearer");
  assert.equal(first.body.scope, "read prepare");
  assert.equal(m.works(access), true);

  const second = await exchange(m.store, code, now);
  assert.equal(second.status, 400);
  assert.equal(second.body.error, "invalid_grant");
  assert.equal(m.works(access), false, "the tokens from the first use stop working");
  assert.ok(m.audits.includes("oauth.code_reused"));
});

test("a code expires, and is bound to its app, redirect URI and verifier", async () => {
  const now = 1_800_000_000_000;
  const m = memory(() => now);
  const late = await codeFor(m.store, now);
  const r = await exchange(m.store, late, now + CODE_TTL_MS + 1);
  assert.equal(r.body.error, "invalid_grant");
  assert.match(String(r.body.error_description), /expired/);

  const overs: Record<string, string>[] = [
    { client_id: "c_zzzzzzzzzzzzzzzzzzzz" },
    { redirect_uri: "https://app.example/other" },
    { code_verifier: `${VERIFIER.slice(0, -1)}A` },
  ];
  for (const over of overs) {
    const code = await codeFor(m.store, now);
    const bad = await exchange(m.store, code, now, over);
    assert.equal(bad.body.error, "invalid_grant", JSON.stringify(over));
    // A failed exchange spends the code too.
    assert.equal((await exchange(m.store, code, now)).body.error, "invalid_grant");
  }
  assert.equal(
    (await exchange(m.store, "cohold_ac_not-a-real-code", now)).body.error,
    "invalid_grant",
  );
  assert.equal((await exchange(m.store, "", now)).body.error, "invalid_request");
});

test("refresh tokens rotate, and reusing a spent one ends the whole connection", async () => {
  let now = 1_800_000_000_000;
  const m = memory(() => now);
  const first = await exchange(m.store, await codeFor(m.store, now), now);
  const r1 = String(first.body.refresh_token);
  const refresh = (rt: string, client = CLIENT.id) =>
    token({ grant_type: "refresh_token", refresh_token: rt, client_id: client }, m.store, now);

  // Another app can't use it, and trying doesn't spend it.
  assert.equal((await refresh(r1, "c_zzzzzzzzzzzzzzzzzzzz")).body.error, "invalid_grant");

  now += 3_600_000;
  const second = await refresh(r1);
  assert.equal(second.status, 200);
  const r2 = String(second.body.refresh_token);
  const a2 = String(second.body.access_token);
  assert.notEqual(r2, r1);
  assert.equal(m.works(a2), true);

  // The spent token comes back: someone else has a copy, so everything stops.
  const replay = await refresh(r1);
  assert.equal(replay.body.error, "invalid_grant");
  assert.ok(m.audits.includes("oauth.refresh_reused"));
  assert.equal(m.works(a2), false);
  assert.equal((await refresh(r2)).body.error, "invalid_grant");
  assert.equal([...m.grants.values()][0]?.revoked, "refresh_reused");
});

test("revoking either token ends the connection; it always answers 200", async () => {
  const now = 1_800_000_000_000;
  const m = memory(() => now);
  const t = await exchange(m.store, await codeFor(m.store, now), now);
  const access = String(t.body.access_token);
  // Named with another app's id, it is left alone.
  assert.equal(
    (await revoke({ token: access, client_id: "c_zzzzzzzzzzzzzzzzzzzz" }, m.store)).status,
    200,
  );
  assert.equal(m.works(access), true);
  assert.equal((await revoke({ token: access }, m.store)).status, 200);
  assert.equal(m.works(access), false);
  const refreshed = await token(
    {
      grant_type: "refresh_token",
      refresh_token: String(t.body.refresh_token),
      client_id: CLIENT.id,
    },
    m.store,
    now,
  );
  assert.equal(refreshed.body.error, "invalid_grant");
  assert.equal((await revoke({ token: "cohold_at_unknown" }, m.store)).status, 200);
  assert.equal((await revoke({}, m.store)).status, 400);
});

test("owner tools need the owner, and the owner's own tick", () => {
  const asked: Scope[] = ["read", "prepare", "owner"];
  assert.deepEqual(scopesGranted(asked, { is: false, ticked: true }), ["read", "prepare"]);
  assert.deepEqual(scopesGranted(asked, { is: true, ticked: false }), ["read", "prepare"]);
  assert.deepEqual(scopesGranted(asked, { is: true, ticked: true }), asked);
  const env = { OWNER_EMAILS: " Boss@Example.com ,x@example.com", OWNER_DIDS: "did:oc:AbC" };
  assert.equal(isOwner({ email: "boss@example.com", didOc: null }, env), true);
  assert.equal(isOwner({ email: null, didOc: "did:oc:abc" }, env), true);
  assert.equal(isOwner({ email: "someone@example.com", didOc: "did:oc:zzz" }, env), false);
  assert.equal(isOwner({ email: "boss@example.com", didOc: null }, {}), false);
  assert.equal(isOwner(undefined, env), false);
});

test("an authorization request survives the sign-in page's next check unchanged", () => {
  const params = {
    response_type: "code",
    client_id: CLIENT.id,
    redirect_uri: "http://localhost:33418/callback?x=1&y=two words",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "a+b/c=~!*'() ünï",
    scope: "read prepare owner",
    resource: `${ORIGIN}/mcp`,
  };
  const path = authorizePath(params);
  // The page sends /signin?next=<path>; the sign-in page reads it back and follows it.
  const next = new URL(`${ORIGIN}/signin?next=${encodeURIComponent(path)}`).searchParams.get(
    "next",
  );
  assert.equal(safeNext(next ?? undefined), path);
  const back = new URL(`${ORIGIN}${path}`);
  assert.equal(back.pathname, "/oauth/authorize");
  assert.deepEqual(Object.fromEntries(back.searchParams), params);
});

test("OAuth endpoints read forms, and JSON objects of strings", async () => {
  const form = await readForm(
    new Request("https://x/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "grant_type=refresh_token&refresh_token=a%2Bb&grant_type=other",
    }),
  );
  assert.deepEqual(form, { grant_type: "refresh_token", refresh_token: "a+b" });
  const bad = await readForm(new Request("https://x/", { method: "POST", body: "x" }));
  assert.ok(bad instanceof Response && bad.status === 400);
});

// ---------------------------------------------------------------------------------------------
// /mcp: tools refuse without a token
// ---------------------------------------------------------------------------------------------

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  },
};
const CALL = {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "whoami", arguments: {} },
};

function mcpRequest(body: unknown, auth?: string, method = "POST"): Request {
  return new Request(`${ORIGIN}/mcp`, {
    method,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(auth ? { authorization: auth } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

const GOOD = `cohold_at_${"a".repeat(43)}`;

function deps(ran: string[]) {
  return {
    origin: ORIGIN,
    async authenticate(t: string) {
      return t === GOOD ? { who: "p_test" } : undefined;
    },
    server(ctx: { who: string }) {
      const s = new McpServer({ name: "cohold-test", version: "1" });
      s.registerTool("whoami", { description: "who" }, async () => {
        ran.push(ctx.who);
        return { content: [{ type: "text", text: ctx.who }] };
      });
      return s;
    },
    info: () => ({ clientId: CLIENT.id, scopes: ["read"] }),
  };
}

test("/mcp refuses every call without a working token, and says where to start OAuth", async () => {
  const ran: string[] = [];
  for (const auth of [
    undefined,
    "Bearer",
    "Basic abc",
    "Bearer not-ours",
    `Bearer cohold_at_${"b".repeat(43)}`,
  ]) {
    for (const body of [INIT, CALL]) {
      const res = await handleMcp(mcpRequest(body, auth), deps(ran));
      assert.equal(res.status, 401, String(auth));
      const www = res.headers.get("www-authenticate") ?? "";
      assert.match(www, /^Bearer /);
      assert.ok(
        www.includes(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`),
      );
      if (auth?.startsWith("Bearer ") && auth !== "Bearer")
        assert.match(www, /error="invalid_token"/);
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
    }
  }
  assert.deepEqual(ran, [], "no tool ran");
});

test("/mcp with a working token lists and runs the connection's tools", async () => {
  const ran: string[] = [];
  const init = await handleMcp(mcpRequest(INIT, `Bearer ${GOOD}`), deps(ran));
  assert.equal(init.status, 200);
  const hello = (await init.json()) as { result: { serverInfo: { name: string } } };
  assert.equal(hello.result.serverInfo.name, "cohold-test");

  const list = await handleMcp(
    mcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/list" }, `Bearer ${GOOD}`),
    deps(ran),
  );
  const tools = (await list.json()) as { result: { tools: { name: string }[] } };
  assert.deepEqual(
    tools.result.tools.map((t) => t.name),
    ["whoami"],
  );
  const call = await handleMcp(mcpRequest(CALL, `Bearer ${GOOD}`), deps(ran));
  const out = (await call.json()) as { result: { content: { text: string }[] } };
  assert.equal(out.result.content[0]?.text, "p_test");
  assert.deepEqual(ran, ["p_test"]);

  // There is no stream to open: GET answers 405 once the token is checked.
  assert.equal((await handleMcp(mcpRequest(null, `Bearer ${GOOD}`, "GET"), deps(ran))).status, 405);
  assert.equal((await handleMcp(mcpRequest(null, undefined, "GET"), deps(ran))).status, 401);
});
