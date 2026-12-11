import { env } from "@/server/env";
import { answer, preflight, resourceMetadata } from "@/server/mcp/http";

/** RFC 9728: Cohold's MCP endpoint and its authorization server (Cohold itself). */
export function GET(): Response {
  return answer(200, resourceMetadata(env().PUBLIC_ORIGIN), {
    "cache-control": "public, max-age=3600",
  });
}

export const OPTIONS = () => preflight();
