import { loadPerson } from "@/server/auth/viewer";
import { env } from "@/server/env";
import { handleMcp, preflight } from "@/server/mcp/http";
import { connectionFor } from "@/server/mcp/store";
import { type Ctx, coholdServer } from "@/server/mcp/tools";

/** Verifying a venture asks two explorers for every anchor's header. */
export const maxDuration = 60;

/**
 * Cohold's MCP server (Streamable HTTP, stateless). Every request carries an OAuth access token
 * (web/server/mcp/oauth.ts); without one it answers 401 with where to start.
 */
async function mcp(req: Request): Promise<Response> {
  const origin = env().PUBLIC_ORIGIN;
  return handleMcp<Ctx>(req, {
    origin,
    async authenticate(token) {
      const conn = await connectionFor(token);
      if (!conn || conn === "slow_down") return conn;
      const person = await loadPerson(conn.personId);
      return person ? { conn, person, origin } : undefined;
    },
    server: coholdServer,
    info: (c) => ({ clientId: c.conn.clientId, scopes: c.conn.scope }),
  });
}

export const GET = mcp;
export const POST = mcp;
export const DELETE = mcp;
export const OPTIONS = () => preflight();
