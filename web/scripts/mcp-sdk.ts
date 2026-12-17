/**
 * Connects to Cohold's MCP server with the official MCP TypeScript SDK client, the code Claude Code
 * and other apps build on: the 401, discovery, then a client id from Claude Code's published
 * metadata document (cimd) or from registration (dcr), PKCE, the token exchange, then tools,
 * prompts, a refresh and a revocation. The browser's part (sign in, Allow) goes over HTTP with a
 * session from an emailed code, so run it against a local server started with MAIL_DIR:
 *
 *   node scripts/mcp-sdk.ts http://localhost:4710 <MAIL_DIR> <email> cimd|dcr
 *
 * The email signs in for real. A new person is named "MCP SDK Smoke <mode>": forget them afterwards,
 * from the repository root, with
 *   node --env-file=.env web/scripts/forget-venture.ts smoke-test-none --people "MCP SDK Smoke cimd" --force
 */
import { readdirSync, readFileSync } from "node:fs";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";

const [ORIGIN = "", MAIL_DIR = "", EMAIL = "", MODE = "cimd"] = process.argv.slice(2);
if (!ORIGIN || !MAIL_DIR || !EMAIL)
  throw new Error("usage: mcp-sdk.ts <origin> <MAIL_DIR> <email> cimd|dcr");
const MCP = new URL(`${ORIGIN}/mcp`);
const REDIRECT = "http://localhost:48123/callback";
let fails = 0;
const check = (ok: unknown, what: string, detail?: unknown) => {
  if (!ok) fails++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${what}${!ok && detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 300)}` : ""}`,
  );
};

// A signed-in browser session for the person.
const jar = new Map([["cohold_quiet", "1"]]);
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
async function web(method: string, path: string, body?: unknown) {
  const res = await fetch(`${ORIGIN}${path}`, {
    method,
    redirect: "manual",
    headers: {
      origin: ORIGIN,
      "sec-fetch-site": "same-origin",
      cookie: cookie(),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie()) {
    const pair = c.split(";")[0] ?? "";
    const i = pair.indexOf("=");
    const v = pair.slice(i + 1);
    if (v) jar.set(pair.slice(0, i), v);
    else jar.delete(pair.slice(0, i));
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // A page, not JSON.
  }
  return { status: res.status, data, text };
}
const asked = await web("POST", "/api/auth/code", { email: EMAIL });
if (asked.status !== 200) throw new Error(`code ${asked.status} ${asked.text}`);
const file = readdirSync(MAIL_DIR)
  .filter((f) => f.endsWith(`-${EMAIL}.txt`))
  .sort()
  .at(-1);
const code = file ? /\b(\d{6})\b/.exec(readFileSync(`${MAIL_DIR}/${file}`, "utf8"))?.[1] : null;
if (!code) throw new Error(`no code mailed to ${EMAIL}`);
const signed = await web("POST", "/api/auth/verify", { email: EMAIL, code });
check(signed.status === 200, "signed in by emailed code", signed.data);
// A new person gets a name to be forgotten by: forget-venture.ts no-venture --people "<name>".
if (signed.data.new_person === true)
  await web("POST", "/api/me", { name: `MCP SDK Smoke ${MODE}` });

// The SDK's provider, in memory, as Claude Code keeps one per server.
let authUrl: URL | null = null;
const store: { tokens?: OAuthTokens; client?: OAuthClientInformationMixed; verifier?: string } = {};
const provider: OAuthClientProvider = {
  get redirectUrl() {
    return REDIRECT;
  },
  get clientMetadata() {
    return {
      client_name: "SDK proof",
      redirect_uris: [REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  },
  clientMetadataUrl:
    MODE === "cimd" ? "https://claude.ai/oauth/claude-code-client-metadata" : undefined,
  state: () => "sdk-state",
  clientInformation: () => store.client,
  saveClientInformation: (c) => {
    store.client = c;
  },
  tokens: () => store.tokens,
  saveTokens: (t) => {
    store.tokens = t;
  },
  redirectToAuthorization: (u) => {
    authUrl = u;
  },
  saveCodeVerifier: (v) => {
    store.verifier = v;
  },
  codeVerifier: () => store.verifier ?? "",
};

// 1. Connecting without a token: the SDK reads the 401, discovers, picks CIMD or DCR, and asks.
const client = new Client({ name: "sdk-proof", version: "1" });
let transport = new StreamableHTTPClientTransport(MCP, { authProvider: provider });
try {
  await client.connect(transport);
  check(false, "the first connect should need sign-in");
} catch (e) {
  check(
    (e as Error)?.constructor?.name === "UnauthorizedError" && authUrl,
    "the 401 starts OAuth",
    String(e),
  );
}
if (!authUrl) throw new Error("the SDK never asked to authorize");
const asked2: URL = authUrl;
const params = Object.fromEntries(asked2.searchParams);
const clientId = params.client_id ?? "";
check(
  MODE === "cimd"
    ? params.client_id === "https://claude.ai/oauth/claude-code-client-metadata"
    : /^c_[A-Za-z0-9]{20}$/.test(clientId),
  `the SDK chose ${MODE === "cimd" ? "Claude Code's metadata document" : "registration"} as client id (${params.client_id})`,
  params,
);
check(
  params.resource === `${ORIGIN}/mcp` && params.code_challenge_method === "S256",
  "it asks for /mcp as the resource, with PKCE S256",
  params,
);

// 2. The browser: the page, then Allow.
const page = await web("GET", `${asked2.pathname}${asked2.search}`);
check(
  page.status === 200 && page.text.includes("use your Cohold account?"),
  "the consent page shows",
  page.status,
);
const allow = await web("POST", "/api/oauth/consent", { params, allow: true, owner: false });
const back = new URL(String(allow.data.redirect));
check(
  back.searchParams.get("iss") === ORIGIN && back.searchParams.get("code"),
  "Allow returns a code and our issuer",
  allow.data,
);

// 3. The SDK trades the code, then connects and works.
const result = await auth(provider, {
  serverUrl: MCP,
  authorizationCode: back.searchParams.get("code") ?? "",
});
check(
  result === "AUTHORIZED" && store.tokens?.access_token,
  "the SDK trades the code for tokens",
  result,
);
transport = new StreamableHTTPClientTransport(MCP, { authProvider: provider });
const c2 = new Client({ name: "sdk-proof", version: "1" });
await c2.connect(transport);
check(
  c2.getServerVersion()?.name === "cohold",
  `connected to ${c2.getServerVersion()?.title} ${c2.getServerVersion()?.version}`,
);
const tools = await c2.listTools();
check(
  tools.tools.length >= 25,
  `tools/list: ${tools.tools.length} tools`,
  tools.tools.map((t) => t.name),
);
const ro = tools.tools.filter((t) => t.annotations?.readOnlyHint).length;
check(ro === 14, `${ro} of them marked read-only`);
const found = await c2.callTool({ name: "search", arguments: { query: "demo" } });
const results = (found.structuredContent as { results?: { id: string }[] } | undefined)?.results;
check(
  results?.some((r) => r.id === "venture:demo-co"),
  "search via the SDK (its output schema checked)",
  found,
);
const got = await c2.callTool({ name: "fetch", arguments: { id: "venture:demo-co" } });
const doc = got.structuredContent as { text?: unknown; url?: string; title?: string } | undefined;
check(
  typeof doc?.text === "string" && doc.url?.endsWith("/v/demo-co"),
  "fetch via the SDK",
  doc?.title,
);
const ver = await c2.callTool({ name: "verify_venture", arguments: { venture: "demo-co" } });
const verText = String((ver.content as { text?: string }[])[0]?.text ?? "");
check(
  !ver.isError && /roots? match|"match": ?true|agree/i.test(verText),
  "verify_venture via the SDK",
  verText.slice(0, 200),
);
const prompts = await c2.listPrompts();
check(
  prompts.prompts.length === 3,
  `prompts/list: ${prompts.prompts.map((p) => p.name).join(", ")}`,
);

// 4. Asked again, the SDK renews with its refresh token rather than sending the person back to
// Cohold; then the refresh token rotates, and revoking ends the connection.
authUrl = null;
const again = await auth(provider, { serverUrl: MCP }).catch((e) => String(e));
check(
  again === "AUTHORIZED" && authUrl === null,
  "auth() again renews without asking the person",
  again,
);
const old = store.tokens?.access_token;
const refreshed = await fetch(`${ORIGIN}/oauth/token`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: store.tokens?.refresh_token ?? "",
    client_id: clientId,
  }),
}).then((r) => r.json() as Promise<Record<string, string>>);
check(
  refreshed.access_token && refreshed.access_token !== old,
  "the refresh token rotates",
  refreshed,
);
await fetch(`${ORIGIN}/oauth/revoke`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ token: refreshed.refresh_token ?? "" }),
});
const after = await fetch(MCP, {
  method: "POST",
  headers: {
    authorization: `Bearer ${refreshed.access_token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
check(after.status === 401, "revoked: 401", after.status);
await c2.close();
console.log(fails ? `${fails} FAILED` : "sdk client: all checks passed");
process.exit(fails ? 1 : 0);
