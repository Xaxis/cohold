import { answer, preflight, readForm } from "@/server/mcp/http";
import { token } from "@/server/mcp/oauth";
import { oauthStore } from "@/server/mcp/store";

/** OAuth 2.1 token endpoint: a code with its PKCE verifier, or a refresh token, for new tokens. */
export async function POST(req: Request): Promise<Response> {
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
