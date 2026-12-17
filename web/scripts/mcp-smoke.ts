/**
 * Drives the MCP server end to end over HTTP, as two people who sign in by emailed code: OAuth
 * discovery, registration, the authorize page and consent, the token exchange, then the tools.
 * The owner drafts a venture through the tools, invites the member, prepares the charter; both
 * sign it with keys made here (the tools never sign); a vote goes through prepare, sign, ballot,
 * result. Then refresh rotation, refresh reuse, revocation, disconnecting from /key, and the owner
 * signing the member out everywhere, each followed by a 401.
 *
 *   MAIL_DIR=<the server's MAIL_DIR> node scripts/mcp-smoke.ts http://localhost:4791 "Smoke Test MCP"
 *
 * Run it against a local server started with MAIL_DIR (the codes are read from there) and
 * OWNER_EMAILS=smoke-test-mcp-owner@example.com (for the owner tools; with SMOKE_TAG=x, use
 * smoke-test-mcp-ownerx@example.com). The venture is real: forget
 * it afterwards with forget-venture.ts, naming both people (it prints the command).
 */
import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { type RecordBody, signRecord } from "@cohold/protocol";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";
import { MCP_TOOLS } from "../lib/mcp-catalog.ts";

const ORIGIN = process.argv[2] ?? "http://localhost:4791";
const NAME = process.argv[3] ?? "Smoke Test MCP";
const MAIL_DIR = process.env.MAIL_DIR;
if (!MAIL_DIR)
  throw new Error("Set MAIL_DIR to the server's MAIL_DIR: the sign-in codes are read there.");
const REDIRECT = "http://localhost:47999/callback";

let failures = 0;
function check(ok: boolean, what: string, detail?: unknown) {
  if (!ok) failures++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${what}${!ok && detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 400)}` : ""}`,
  );
}

interface Person {
  email: string;
  name: string;
  jar: Map<string, string>;
  priv: string;
  address: string;
  id?: string;
}

function person(email: string, name: string): Person {
  const priv = randomBytes(32).toString("hex");
  return {
    email,
    name,
    jar: new Map([["cohold_quiet", "1"]]),
    priv,
    address: addressFromPrivateKey(priv, "p2tr"),
  };
}

const cookieOf = (p: Person) => [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");

async function web(p: Person | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${ORIGIN}${path}`, {
    method,
    redirect: "manual",
    headers: {
      origin: ORIGIN,
      "sec-fetch-site": "same-origin",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(p ? { cookie: cookieOf(p) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const eq = pair?.indexOf("=") ?? -1;
    if (p && pair && eq > 0) {
      const v = pair.slice(eq + 1);
      if (v) p.jar.set(pair.slice(0, eq), v);
      else p.jar.delete(pair.slice(0, eq));
    }
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { text };
  }
  return { status: res.status, location: res.headers.get("location"), data, text };
}

async function signIn(p: Person) {
  const asked = await web(p, "POST", "/api/auth/code", { email: p.email });
  if (asked.status !== 200) throw new Error(`code: ${asked.status} ${asked.text}`);
  const file = readdirSync(MAIL_DIR as string)
    .filter((f) => f.endsWith(`-${p.email}.txt`))
    .sort()
    .at(-1);
  const code = file && /\b(\d{6})\b/.exec(readFileSync(`${MAIL_DIR}/${file}`, "utf8"))?.[1];
  if (!code) throw new Error(`no code mailed to ${p.email}`);
  const v = await web(p, "POST", "/api/auth/verify", { email: p.email, code });
  if (v.status !== 200) throw new Error(`verify: ${v.status} ${v.text}`);
  await web(p, "POST", "/api/me", { name: p.name });
  const c = await web(p, "POST", "/api/keys/challenge", {});
  const k = await web(p, "POST", "/api/keys", {
    challenge: c.data.id,
    address: p.address,
    signature: signMessage(p.address, String(c.data.statement), p.priv),
    kind: "device",
    label: "MCP smoke",
  });
  check(k.status === 200, `${p.name} signed in by email code and added a key`, k.data);
}

const b64url = (b: Buffer) => b.toString("base64url");

async function token(form: Record<string, string>) {
  const res = await fetch(`${ORIGIN}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  return { status: res.status, data: (await res.json()) as Record<string, string> };
}

interface Tokens {
  access: string;
  refresh: string;
  scope: string;
}

/** The whole authorization code flow, as a browser and an MCP client would run it. */
async function connect(
  p: Person,
  clientId: string,
  scope: string,
  owner: boolean,
): Promise<Tokens> {
  const verifier = b64url(randomBytes(48));
  const state = b64url(randomBytes(12));
  const params = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    state,
    scope,
    resource: `${ORIGIN}/mcp`,
  };
  const url = `/oauth/authorize?${new URLSearchParams(params).toString()}`;
  // Signed out, the page sends the browser to sign in, and back here after.
  const out = await web(null, "GET", url);
  const next = out.location ? new URL(out.location, ORIGIN).searchParams.get("next") : null;
  check(
    out.status === 307 && !!next?.startsWith("/oauth/authorize?"),
    "signed out: authorize sends you to sign in",
    out,
  );
  const back = await web(p, "GET", `/signin?next=${encodeURIComponent(next ?? "")}`);
  check(
    back.status === 307 && back.location === next,
    "signed in: /signin follows next back to the authorize page unchanged",
    back.location,
  );
  const page = await web(p, "GET", next ?? url);
  check(
    page.status === 200 && page.text.includes("use your Cohold account?"),
    "the consent page asks the person",
    page.status,
  );
  const answer = await web(p, "POST", "/api/oauth/consent", {
    params: Object.fromEntries(new URL(next ?? url, ORIGIN).searchParams),
    allow: true,
    owner,
  });
  const to = new URL(String(answer.data.redirect));
  check(
    to.origin + to.pathname === REDIRECT &&
      to.searchParams.get("state") === state &&
      to.searchParams.get("iss") === ORIGIN,
    "Allow sends the person back to the app with a code, its state and our issuer",
    answer.data,
  );
  const t = await token({
    grant_type: "authorization_code",
    code: to.searchParams.get("code") ?? "",
    code_verifier: verifier,
    redirect_uri: REDIRECT,
    client_id: clientId,
  });
  check(
    t.status === 200 && t.data.token_type === "Bearer",
    "the code and verifier trade for tokens",
    t.data,
  );
  const again = await token({
    grant_type: "authorization_code",
    code: to.searchParams.get("code") ?? "",
    code_verifier: verifier,
    redirect_uri: REDIRECT,
    client_id: clientId,
  });
  check(again.data.error === "invalid_grant", "the same code a second time is refused", again.data);
  // That reuse ended the connection the first use made: connect once more for a working one.
  if (again.data.error === "invalid_grant") {
    const probe = await mcpRaw(t.data.access_token ?? "", {
      jsonrpc: "2.0",
      id: 0,
      method: "tools/list",
    });
    check(probe.status === 401, "and ends the tokens the first use gave", probe.status);
    return connectOnce(p, clientId, scope, owner);
  }
  return {
    access: t.data.access_token ?? "",
    refresh: t.data.refresh_token ?? "",
    scope: t.data.scope ?? "",
  };
}

/** The flow again, without the checks: for a fresh connection. */
async function connectOnce(
  p: Person,
  clientId: string,
  scope: string,
  owner: boolean,
): Promise<Tokens> {
  const verifier = b64url(randomBytes(48));
  const params = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    state: "s",
    scope,
  };
  const answer = await web(p, "POST", "/api/oauth/consent", { params, allow: true, owner });
  const code = new URL(String(answer.data.redirect)).searchParams.get("code") ?? "";
  const t = await token({
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT,
    client_id: clientId,
  });
  if (t.status !== 200) throw new Error(`token: ${JSON.stringify(t.data)}`);
  return {
    access: t.data.access_token ?? "",
    refresh: t.data.refresh_token ?? "",
    scope: t.data.scope ?? "",
  };
}

async function mcpRaw(access: string, body: unknown) {
  const res = await fetch(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${access}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, www: res.headers.get("www-authenticate"), text: await res.text() };
}

let rpc = 10;
/** Calls a tool; answers its parsed JSON (or text) and whether it was an error. */
async function tool(access: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcpRaw(access, {
    jsonrpc: "2.0",
    id: ++rpc,
    method: "tools/call",
    params: { name, arguments: args },
  });
  if (r.status !== 200) return { status: r.status, error: true, value: r.text as unknown };
  const msg = JSON.parse(r.text) as {
    result?: { isError?: boolean; content: { text: string }[] };
    error?: unknown;
  };
  if (!msg.result) return { status: r.status, error: true, value: msg.error };
  const text = msg.result.content[0]?.text ?? "";
  let value: unknown = text;
  try {
    value = JSON.parse(text);
  } catch {
    // A refusal is a sentence.
  }
  return { status: r.status, error: !!msg.result.isError, value };
}

async function toolNames(access: string): Promise<string[]> {
  await mcpRaw(access, {
    jsonrpc: "2.0",
    id: ++rpc,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "mcp-smoke", version: "1" },
    },
  });
  const r = await mcpRaw(access, { jsonrpc: "2.0", id: ++rpc, method: "tools/list" });
  return (
    (JSON.parse(r.text) as { result: { tools: { name: string }[] } }).result?.tools ?? []
  ).map((t) => t.name);
}

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

/** Signs a record as the browser's SignPanel does, and sends the stamp. */
async function sign(p: Person, id: string) {
  const r = (await (await fetch(`${ORIGIN}/api/records/${id}`)).json()) as { body: RecordBody };
  const envelope = await signRecord(
    r.body,
    { address: p.address, signMessage: async (m) => signMessage(p.address, m, p.priv) },
    now(),
  );
  const res = await web(p, "POST", `/api/records/${id}/stamps`, { envelope });
  check(res.status === 200, `${p.name} signed ${id.slice(0, 12)} in the browser's way`, res.data);
  return res.data as { published: boolean; slug: string | null };
}

const v = (x: { value: unknown }) => x.value as Record<string, unknown>;

// ---------------------------------------------------------------------------------------------

const prm = (await (
  await fetch(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`)
).json()) as Record<string, unknown>;
const asm = (await (
  await fetch(`${ORIGIN}/.well-known/oauth-authorization-server`)
).json()) as Record<string, unknown>;
check(
  prm.resource === `${ORIGIN}/mcp` && (prm.authorization_servers as string[])[0] === ORIGIN,
  "protected resource metadata names /mcp and Cohold as its authorization server",
  prm,
);
check(
  asm.issuer === ORIGIN &&
    (asm.code_challenge_methods_supported as string[]).join() === "S256" &&
    asm.client_id_metadata_document_supported === true,
  "authorization server metadata: S256 only, registration, revocation and metadata documents",
  asm,
);
const bare = await fetch(`${ORIGIN}/mcp`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
});
check(
  bare.status === 401 &&
    (bare.headers.get("www-authenticate") ?? "").includes("resource_metadata="),
  "/mcp without a token: 401 pointing at the metadata",
  bare.status,
);

const reg = await fetch(`${ORIGIN}/oauth/register`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: "https://some-other.example" },
  body: JSON.stringify({
    client_name: `${NAME} client`,
    redirect_uris: [REDIRECT],
    token_endpoint_auth_method: "none",
  }),
});
const client = (await reg.json()) as {
  client_id: string;
  token_endpoint_auth_method: string;
  redirect_uris: string[];
};
check(
  reg.status === 201 && client.token_endpoint_auth_method === "none",
  "an app registers itself, cross-origin, as a public client",
  client,
);
const badReg = await fetch(`${ORIGIN}/oauth/register`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ redirect_uris: ["http://evil.example/cb"] }),
});
check(
  badReg.status === 400,
  "a plain-http redirect URI off this computer is refused",
  badReg.status,
);

// SMOKE_TAG keeps repeat runs apart (each address gets 5 codes an hour); the server's OWNER_EMAILS
// must name the owner's address with the same tag.
const tag = (process.env.SMOKE_TAG ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 12);
const owner = person(`smoke-test-mcp-owner${tag}@example.com`, "Ada MCP Smoke");
const member = person(`smoke-test-mcp-member${tag}@example.com`, "Ben MCP Smoke");
await signIn(owner);
await signIn(member);

// Deny first: the app hears no.
const denied = await web(owner, "POST", "/api/oauth/consent", {
  params: {
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: REDIRECT,
    code_challenge: b64url(createHash("sha256").update("x".repeat(43)).digest()),
    code_challenge_method: "S256",
    state: "d",
  },
  allow: false,
});
check(
  new URL(String(denied.data.redirect)).searchParams.get("error") === "access_denied",
  "Deny sends access_denied back",
  denied.data,
);

let a = await connect(owner, client.client_id, "read prepare owner", true);
check(
  a.scope === "read prepare owner",
  "the owner, ticking the box, grants the owner tools too",
  a.scope,
);
const names = await toolNames(a.access);
{
  // /connect lists the tools from lib/mcp-catalog.ts: the owner's connection must have exactly those.
  const listed = [...MCP_TOOLS.read, ...MCP_TOOLS.prepare, ...MCP_TOOLS.owner].map((t) => t.name);
  check(
    names.length === listed.length && listed.every((n) => names.includes(n)),
    `tools/list (${String(names.length)} tools) is exactly what /connect lists`,
    {
      extra: names.filter((n) => !listed.includes(n)),
      missing: listed.filter((n) => !names.includes(n)),
    },
  );
}

// One message per request: a batch would run many tool calls for one count against the limit.
const batch = await mcpRaw(a.access, [
  { jsonrpc: "2.0", id: 1, method: "tools/list" },
  { jsonrpc: "2.0", id: 2, method: "tools/list" },
]);
check(batch.status === 400, "a JSON-RPC batch is refused", batch.status);

// Before consent an error never redirects: the page shows it, with a link back to the app.
{
  const bad = await fetch(
    `${ORIGIN}/oauth/authorize?${new URLSearchParams({ client_id: client.client_id, redirect_uri: client.redirect_uris[0] ?? "" }).toString()}`,
    { redirect: "manual" },
  );
  const text = await bad.text();
  check(
    bad.status === 200 && text.includes("Return to"),
    "an authorize error shows on the page, never a redirect",
    bad.status,
  );
}

const who = v(await tool(a.access, "whoami"));
check(
  who.owner === true && (who.signing_keys as string[])[0] === owner.address,
  "whoami: the owner, with the key just added",
  who,
);

const dir = await tool(a.access, "search_ventures", { limit: 5 });
check(!dir.error && Array.isArray(dir.value), "search_ventures lists the directory", dir.value);
// ChatGPT's deep research and company knowledge call only search and fetch, in these shapes.
{
  const found = await mcpRaw(a.access, {
    jsonrpc: "2.0",
    id: ++rpc,
    method: "tools/call",
    params: { name: "search", arguments: { query: "demo" } },
  });
  const sc = (
    JSON.parse(found.text) as { result?: { structuredContent?: { results?: unknown[] } } }
  ).result?.structuredContent?.results as { id: string; title: string; url: string }[] | undefined;
  check(
    !!sc?.some((r) => r.id === "venture:demo-co" && r.url === `${ORIGIN}/v/demo-co` && r.title),
    "search finds demo-co as {id, title, url}",
    sc,
  );
  for (const id of ["venture:demo-co", `${ORIGIN}/v/demo-co`]) {
    const got = await mcpRaw(a.access, {
      jsonrpc: "2.0",
      id: ++rpc,
      method: "tools/call",
      params: { name: "fetch", arguments: { id } },
    });
    const d = (JSON.parse(got.text) as { result?: { structuredContent?: Record<string, unknown> } })
      .result?.structuredContent;
    check(
      d?.id === id &&
        d.url === `${ORIGIN}/v/demo-co` &&
        typeof d.title === "string" &&
        String(d.text).includes("state_root"),
      `fetch ${id.startsWith("http") ? "by page URL" : "by id"}: {id, title, text, url, metadata}`,
      d,
    );
  }
  const none = await tool(a.access, "fetch", { id: "draft:d_nothing" });
  check(none.error, "fetch refuses an id that isn't there or isn't yours", none.value);
  const prompts = await mcpRaw(a.access, { jsonrpc: "2.0", id: ++rpc, method: "prompts/list" });
  const pn = (
    (JSON.parse(prompts.text) as { result?: { prompts: { name: string }[] } }).result?.prompts ?? []
  ).map((x) => x.name);
  check(
    ["whats_waiting_for_me", "explain_venture", "start_a_venture"].every((n) => pn.includes(n)),
    "prompts/list offers the three prompts",
    pn,
  );
  const got = await mcpRaw(a.access, {
    jsonrpc: "2.0",
    id: ++rpc,
    method: "prompts/get",
    params: { name: "explain_venture", arguments: { venture: "demo-co" } },
  });
  check(
    got.text.includes("demo-co") && got.text.includes("verify_venture"),
    "prompts/get fills in the venture",
    got.text.slice(0, 200),
  );
  const hello = await mcpRaw(a.access, {
    jsonrpc: "2.0",
    id: ++rpc,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "mcp-smoke", version: "1" },
    },
  });
  const info = (
    JSON.parse(hello.text) as {
      result?: { protocolVersion: string; serverInfo: { icons?: { src: string }[] } };
    }
  ).result;
  check(
    info?.protocolVersion === "2025-11-25" &&
      info.serverInfo.icons?.[0]?.src === `${ORIGIN}/icon.svg`,
    "initialize on 2025-11-25 answers in kind, with Cohold's icon",
    info,
  );
}

// Claude, Claude Code and ChatGPT name themselves by the URL of a metadata document they publish
// (CIMD) rather than registering: Cohold fetches the real documents and holds each to its list.
for (const [id, name, redirect] of [
  [
    "https://claude.ai/oauth/mcp-oauth-client-metadata",
    "Claude",
    "https://claude.ai/api/mcp/auth_callback",
  ],
  [
    "https://chatgpt.com/oauth/client.json",
    "ChatGPT",
    "https://chatgpt.com/connector_platform_oauth_redirect",
  ],
  [
    "https://claude.ai/oauth/claude-code-client-metadata",
    "Claude Code",
    "http://localhost:51234/callback",
  ],
] as const) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: id,
    redirect_uri: redirect,
    code_challenge: b64url(createHash("sha256").update("y".repeat(43)).digest()),
    code_challenge_method: "S256",
    state: "m",
    scope: "read prepare owner offline_access",
    resource: `${ORIGIN}/mcp`,
  });
  const page = await web(owner, "GET", `/oauth/authorize?${q.toString()}`);
  check(
    page.status === 200 &&
      page.text.includes(name) &&
      page.text.includes("use your Cohold account?"),
    `${name}'s metadata document: the consent page names it`,
    page.status,
  );
  const elsewhere = new URLSearchParams(q);
  elsewhere.set("redirect_uri", "https://evil.example/cb");
  const off = await web(owner, "GET", `/oauth/authorize?${elsewhere.toString()}`);
  check(
    off.text.includes("never registered"),
    `${name}: a redirect URI its document doesn't list is refused on the page`,
    off.status,
  );
}
{
  const cc = await connectOnce(
    owner,
    "https://claude.ai/oauth/claude-code-client-metadata",
    "read",
    false,
  );
  const n = await toolNames(cc.access);
  check(
    n.includes("search") && n.includes("fetch") && !n.includes("create_draft"),
    "Claude Code's document connects end to end; a read-only connection has no prepare tools",
    n,
  );
  const r = await fetch(`${ORIGIN}/oauth/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: cc.refresh }).toString(),
  });
  check(r.status === 200, "and revokes", r.status);
  for (const bad of [
    "https://127.0.0.1/oauth/x",
    "https://cohold-no-such-host.invalid/client.json",
  ]) {
    const q = new URLSearchParams({
      response_type: "code",
      client_id: bad,
      redirect_uri: REDIRECT,
    });
    const page = await web(owner, "GET", `/oauth/authorize?${q.toString()}`);
    check(
      page.text.includes("couldn&#x27;t read this app") ||
        page.text.includes("couldn't read this app"),
      `a client id Cohold can't read (${new URL(bad).host}) is refused on the page`,
      page.status,
    );
  }
}

const demo = await tool(a.access, "get_venture", { venture: "demo-co" });
if (!demo.error) {
  const d = v(demo);
  check(
    Array.isArray(d.owners) && typeof d.state_root === "string",
    "get_venture demo-co: owners, seats, votes, rules",
    Object.keys(d),
  );
  const ver = v(await tool(a.access, "verify_venture", { venture: "demo-co" }));
  check(
    ver.match === true,
    `verify_venture demo-co: ${String(ver.signatures)} signatures, roots match`,
    ver,
  );
  const recs = v(await tool(a.access, "list_records", { venture: "demo-co", limit: 3 }));
  check(Array.isArray(recs.published), "list_records demo-co", recs);
  const first = (recs.published as { id: string }[])[0];
  if (first) check(!(await tool(a.access, "get_record", { id: first.id })).error, "get_record");
  check(
    !(await tool(a.access, "venture_clock", { venture: "demo-co" })).error,
    "venture_clock demo-co",
  );
  const refused = await tool(a.access, "prepare_proposal", { venture: "demo-co", title: "never" });
  check(
    refused.error,
    "prepare_proposal where the person holds nothing is refused before anything is stored",
    refused.value,
  );
} else console.log(`note: demo-co not here (${JSON.stringify(demo.value)})`);

// A venture drafted through the tools.
const draft = v(
  await tool(a.access, "create_draft", { name: NAME, tagline: "Drafted through MCP." }),
);
check(typeof draft.id === "string" && draft.status === "editing", "create_draft", draft);
const edited = v(
  await tool(a.access, "edit_draft", {
    draft: draft.id,
    charter: { voting: { min_period_blocks: 2016 } },
    founders: [
      { key: (draft.founders as { key: string }[])[0]?.key, role: "CEO", shares: 6_000_000 },
    ],
  }),
);
check(
  (edited.charter as { voting: { min_period_blocks: number } }).voting.min_period_blocks === 2016,
  "edit_draft merged a charter change",
  edited.charter,
);
const badCharter = await tool(a.access, "edit_draft", {
  draft: draft.id,
  charter: { voting: { min_period_blocks: -5 } },
});
check(
  badCharter.error,
  "edit_draft refuses a charter the protocol wouldn't parse",
  badCharter.value,
);
const inv = v(
  await tool(a.access, "invite_cofounder", {
    draft: draft.id,
    email: member.email,
    name: member.name,
    shares: 4_000_000,
  }),
);
check(typeof inv.link === "string", "invite_cofounder gives the invitation link", inv);
const early = await tool(a.access, "prepare_charter_signing", { draft: draft.id });
check(early.error, "prepare_charter_signing waits for the invited founder", early.value);
const accepted = await web(member, "POST", "/api/invites/accept", {
  token: String(inv.link).split("/invite/")[1],
  address: member.address,
});
check(accepted.status === 200, "the member accepts the invitation with their key", accepted.data);
const formation = v(await tool(a.access, "prepare_charter_signing", { draft: draft.id }));
check(
  String(formation.sign_here).startsWith(`${ORIGIN}/r/`),
  "prepare_charter_signing answers the signing link",
  formation,
);
const fid = String(formation.record);
check((await fetch(String(formation.sign_here))).status === 200, "the signing link opens");
await sign(owner, fid);
const formed = await sign(member, fid);
check(formed.published && !!formed.slug, "both founders signed: the venture formed", formed);
const slug = String(formed.slug);

const mine = await tool(a.access, "my_ventures");
check(JSON.stringify(mine.value).includes(slug), "my_ventures lists it", mine.value);
const state = v(await tool(a.access, "get_venture", { venture: slug }));
check(
  (state.owners as unknown[]).length === 2 && (state.founders as unknown[]).length === 2,
  "get_venture: two owners with vesting, two seats",
  state,
);

// A vote: prepared by the tools, signed by people.
const prop = v(
  await tool(a.access, "prepare_proposal", {
    venture: slug,
    title: "Smoke Test MCP vote",
    text: "Prepared over MCP.",
  }),
);
check(typeof prop.record === "string", "prepare_proposal answers a record to sign", prop);
const pid = String(prop.record);
await sign(owner, pid);
const pending = await tool(a.access, "my_pending_signatures");
check(!pending.error, "my_pending_signatures");

const b = await connect(member, client.client_id, "read prepare owner", true);
check(
  b.scope === "read prepare",
  "someone who isn't the owner never gets the owner tools",
  b.scope,
);
const bNames = await toolNames(b.access);
check(!bNames.some((n) => n.startsWith("owner_")), "and doesn't see them", bNames);

for (const [p, t] of [
  [owner, a],
  [member, b],
] as const) {
  const ballot = v(
    await tool(t.access, "prepare_ballot", { venture: slug, proposal: pid, choice: "yes" }),
  );
  check(typeof ballot.record === "string", `prepare_ballot for ${p.name}`, ballot);
  await sign(p, String(ballot.record));
}
const vote = v(await tool(a.access, "get_vote", { venture: slug, proposal: pid }));
check((vote.ballots as unknown[]).length === 2, "get_vote shows both ballots", vote);
const result = v(await tool(a.access, "prepare_result", { venture: slug, proposal: pid }));
check(typeof result.record === "string", "prepare_result (the yes votes carry it)", result);
await sign(owner, String(result.record));
const after = v(await tool(a.access, "get_vote", { venture: slug, proposal: pid }));
check(after.status === "resolved" && after.passed === true, "the vote is resolved: passed", after);

const upd = await tool(a.access, "prepare_update", {
  venture: slug,
  title: "Smoke update",
  text: "Prepared, never signed.",
});
check(!upd.error, "prepare_update answers a link", upd.value);
const rekey = await tool(a.access, "prepare_key_change", {
  venture: slug,
  from: owner.address,
  to: owner.address,
});
check(rekey.error, "prepare_key_change needs another of your own keys", rekey.value);
check(!(await tool(a.access, "venture_clock", { venture: slug })).error, "venture_clock");

const overview = v(await tool(a.access, "owner_overview"));
check(typeof overview.people === "number", "owner_overview", overview);
const found = await tool(a.access, "owner_find_person", { query: "smoke-test-mcp" });
const memberId = (found.value as { id: string; email: string }[]).find(
  (x) => x.email === member.email,
)?.id;
check(!!memberId, "owner_find_person finds the member", found.value);

// Refresh rotates; reusing the spent one ends the connection.
const r1 = await token({
  grant_type: "refresh_token",
  refresh_token: a.refresh,
  client_id: client.client_id,
});
check(
  r1.status === 200 && r1.data.refresh_token !== a.refresh,
  "refresh rotates the refresh token",
  r1.data,
);
check(
  (await mcpRaw(r1.data.access_token ?? "", { jsonrpc: "2.0", id: 1, method: "tools/list" }))
    .status === 200,
  "the new access token works",
);
const reuse = await token({
  grant_type: "refresh_token",
  refresh_token: a.refresh,
  client_id: client.client_id,
});
check(reuse.data.error === "invalid_grant", "the spent refresh token is refused", reuse.data);
const dead = await mcpRaw(r1.data.access_token ?? "", {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/list",
});
check(
  dead.status === 401 && (dead.www ?? "").includes('error="invalid_token"'),
  "and the whole connection ended: 401",
  dead,
);

// Revoking a token ends it.
a = await connectOnce(owner, client.client_id, "read prepare", false);
const keyPage = await web(owner, "GET", "/key");
check(
  keyPage.text.includes(`${NAME} client`) && keyPage.text.includes("Connected apps"),
  "/key lists the connected app",
);
const rv = await fetch(`${ORIGIN}/oauth/revoke`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ token: a.access, client_id: client.client_id }).toString(),
});
check(rv.status === 200, "/oauth/revoke answers 200");
check(
  (await mcpRaw(a.access, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "a revoked token: 401",
);
check(
  (
    await token({
      grant_type: "refresh_token",
      refresh_token: a.refresh,
      client_id: client.client_id,
    })
  ).data.error === "invalid_grant",
  "its refresh token too",
);

// Disconnecting on /key ends it.
a = await connectOnce(owner, client.client_id, "read prepare owner", true);
const grant = /g_[A-Za-z0-9]{16}/.exec((await web(owner, "GET", "/key")).text)?.[0];
const dc = await web(owner, "POST", "/api/oauth/disconnect", { grant });
check(dc.status === 200, "Disconnect on /key", dc.data);
check(
  (await mcpRaw(a.access, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "a disconnected app: 401",
);

// The owner's sign-out tool only links to the desk; the owner presses it there (here, through the
// desk's own API), and the member's app stops too.
a = await connectOnce(owner, client.client_id, "read prepare owner", true);
const out = v(await tool(a.access, "owner_sign_out_person", { person: memberId }));
check(
  String(out.confirm_at).endsWith(`/admin/people/${String(memberId)}`),
  "owner_sign_out_person links to the desk",
  out,
);
const desk = await web(owner, "POST", "/api/admin", { op: "sign_out", person: memberId });
check(desk.status === 200, "the owner signs the member out from the desk", desk.data);
check(
  (await mcpRaw(b.access, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "the member's app: 401",
);
check((await web(member, "GET", "/home")).status === 307, "the member's browser session ended too");
await fetch(`${ORIGIN}/oauth/revoke`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ token: a.refresh }).toString(),
});

console.log(`\nventure: ${ORIGIN}/v/${slug}`);
console.log(
  `forget it: node --env-file=.env web/scripts/forget-venture.ts ${slug} --people "${owner.name},${member.name}" --force`,
);
console.log(failures ? `\n${String(failures)} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
