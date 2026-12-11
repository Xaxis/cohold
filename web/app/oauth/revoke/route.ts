import { answer, preflight, readForm } from "@/server/mcp/http";
import { revoke } from "@/server/mcp/oauth";
import { oauthStore } from "@/server/mcp/store";

/** OAuth token revocation (RFC 7009): either token ends its whole connection. */
export async function POST(req: Request): Promise<Response> {
  const form = await readForm(req);
  if (form instanceof Response) return form;
  try {
    const a = await revoke(form, oauthStore);
    return answer(a.status, a.body);
  } catch (e) {
    console.error("oauth revoke failed", e);
    return answer(500, { error: "server_error", error_description: "Try again in a minute." });
  }
}

export const OPTIONS = () => preflight();
