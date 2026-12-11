import { take } from "@/server/auth/limits";
import { clientIp, ipPrefix } from "@/server/auth/people";
import { answer, preflight, readForm } from "@/server/mcp/http";
import { token } from "@/server/mcp/oauth";
import { oauthStore } from "@/server/mcp/store";

/** OAuth 2.1 token endpoint: a code with its PKCE verifier, or a refresh token, for new tokens. */
export async function POST(req: Request): Promise<Response> {
  // Each exchange writes rows: a network gets a generous but finite number an hour.
  const room = await take([
    { name: "oauth-token-ip-h", who: ipPrefix(clientIp(req.headers)), limit: 600, windowSec: 3600 },
  ]);
  if (!room.ok)
    return answer(
      429,
      { error: "slow_down", error_description: "Too many token requests. Try again later." },
      { "retry-after": String(room.retryAfterSec) },
    );
  const form = await readForm(req);
  if (form instanceof Response) return form;
  try {
    const a = await token(form, oauthStore);
    return answer(a.status, a.body, { pragma: "no-cache" });
  } catch (e) {
    console.error("oauth token failed", e);
    return answer(500, { error: "server_error", error_description: "Try again in a minute." });
  }
}

export const OPTIONS = () => preflight();
