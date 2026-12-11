import { env } from "@/server/env";
import { answer, preflight, serverMetadata } from "@/server/mcp/http";

/** RFC 8414: where apps register, ask a person, trade codes for tokens, and revoke them. */
export function GET(): Response {
  return answer(200, serverMetadata(env().PUBLIC_ORIGIN), {
    "cache-control": "public, max-age=3600",
  });
}

export const OPTIONS = () => preflight();
