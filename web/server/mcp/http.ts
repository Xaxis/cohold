/**
 * The HTTP edges of Cohold's MCP server: discovery documents, CORS, the bearer token check and the
 * Streamable HTTP transport. Nothing here reads the database; the route handlers pass that in, so
 * the tests drive these exactly as a client would.
 *
 * The OAuth and MCP endpoints answer any origin: they take no cookie, only a bearer token or a
 * one-use code, so a page on another site gains nothing a script couldn't do anyway.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerOf } from "../bearer.ts";
import { ACCESS, resourceOf, SCOPES } from "./oauth.ts";

export const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

/** The same response with CORS headers and no caching. */
export function open(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export const preflight = () => open(new Response(null, { status: 204 }));

export function answer(status: number, body: unknown, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  h.set("content-type", "application/json");
  return open(new Response(JSON.stringify(body), { status, headers: h }));
}

export const metadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/mcp`;

/** RFC 9728: what /mcp is, and who issues its tokens (Cohold itself). */
export function resourceMetadata(origin: string) {
  return {
    resource: resourceOf(origin),
    authorization_servers: [origin],
    scopes_supported: [...SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Cohold",
    resource_documentation: `${origin}/how`,
  };
}

/** RFC 8414: where to register, ask, trade and revoke, and that a metadata document will do. */
export function serverMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    // offline_access is accepted and ignored: every connection gets a refresh token anyway, and
    // some apps only keep one when the server lists it.
    scopes_supported: [...SCOPES, "offline_access"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
    // An app may use the https URL of its own metadata document as its client id, as Claude and
    // ChatGPT prefer to, instead of registering (oauth.ts, parseClientDocument).
    client_id_metadata_document_supported: true,
    service_documentation: `${origin}/how`,
  };
}

/** 401 that tells a client where to start OAuth (RFC 9728 section 5.1). */
export function challenge(origin: string, invalid?: string): Response {
  const parts = [`resource_metadata="${metadataUrl(origin)}"`];
  if (invalid) parts.unshift(`error="invalid_token"`, `error_description="${invalid}"`);
  return answer(
    401,
    {
      error: invalid ? "invalid_token" : "unauthorized",
      error_description: invalid ?? "Connect your Cohold account: this needs a bearer token.",
    },
    { "www-authenticate": `Bearer ${parts.join(", ")}` },
  );
}

/**
 * An OAuth request's parameters: a form, as RFC 6749 sends them, or a JSON object of strings. Only
 * the first value of a repeated name counts. A 400 to return as-is when the body is neither.
 */
export async function readForm(
  req: Request,
  max = 16_384,
): Promise<Record<string, string> | Response> {
  const bad = (d: string) => answer(400, { error: "invalid_request", error_description: d });
  const type = req.headers.get("content-type") ?? "";
  const text = await req.text();
  if (text.length > max) return bad("Too large.");
  if (type.includes("application/x-www-form-urlencoded")) {
    const out: Record<string, string> = {};
    for (const [k, v] of new URLSearchParams(text)) if (!(k in out)) out[k] = v;
    return out;
  }
  if (type.includes("application/json")) {
    try {
      const v: unknown = JSON.parse(text);
      if (!v || typeof v !== "object" || Array.isArray(v)) return bad("Send a JSON object.");
      return Object.fromEntries(
        Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"),
      );
    } catch {
      return bad("That isn't JSON.");
    }
  }
  return bad("Send application/x-www-form-urlencoded.");
}

/** A JSON object body, for registration. A 400 to return as-is otherwise. */
export async function readJson(req: Request, max = 16_384): Promise<unknown | Response> {
  const text = await req.text();
  if (text.length > max)
    return answer(400, { error: "invalid_client_metadata", error_description: "Too large." });
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return answer(400, { error: "invalid_client_metadata", error_description: "That isn't JSON." });
  }
}

export interface McpDeps<Ctx> {
  origin: string;
  /** The connection a well-formed access token belongs to, or undefined when it doesn't work. */
  authenticate(token: string): Promise<Ctx | undefined | "slow_down">;
  /** A server with the tools this connection may use. */
  server(ctx: Ctx): McpServer;
  /** Scopes and app id, for the SDK's auth info. */
  info(ctx: Ctx): { clientId: string; scopes: string[] };
}

/**
 * One MCP request, stateless: each POST gets a fresh server with this connection's tools and a
 * JSON answer, so any function instance can serve any request. There is no stream to resume, so
 * GET and DELETE answer 405 once the token is checked.
 */
export async function handleMcp<Ctx>(req: Request, deps: McpDeps<Ctx>): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const token = bearerOf(req);
  if (!token) return challenge(deps.origin);
  if (!ACCESS.test(token)) return challenge(deps.origin, "That isn't a Cohold access token.");
  const ctx = await deps.authenticate(token);
  if (ctx === "slow_down")
    return answer(
      429,
      { error: "slow_down", error_description: "Too many requests. Try again in a few minutes." },
      { "retry-after": "60" },
    );
  if (!ctx)
    return challenge(
      deps.origin,
      "This token has expired or was revoked. Refresh or connect again.",
    );
  if (req.method !== "POST")
    return answer(
      405,
      { error: "method_not_allowed", error_description: "Send MCP messages by POST." },
      { allow: "POST, OPTIONS" },
    );
  // One message per request: a JSON-RPC batch would run up to 100 tool calls for one count
  // against the connection's limit.
  const text = await req.text();
  if (text.length > 256 * 1024)
    return answer(413, { error: "too_large", error_description: "Send at most 256 KB." });
  if (text.trimStart().startsWith("["))
    return answer(400, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Send one JSON-RPC message per request, not a batch." },
    });
  const message = new Request(req.url, { method: req.method, headers: req.headers, body: text });
  const server = deps.server(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 256 * 1024,
  });
  await server.connect(transport);
  try {
    const { clientId, scopes } = deps.info(ctx);
    const res = await transport.handleRequest(message, {
      authInfo: { token, clientId, scopes, resource: new URL(resourceOf(deps.origin)) },
    });
    // The answer is complete JSON, so it can be read before the server closes.
    const body = await res.arrayBuffer();
    return open(
      new Response(body.byteLength ? body : null, { status: res.status, headers: res.headers }),
    );
  } finally {
    await server.close();
  }
}
