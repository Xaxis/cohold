import { take } from "@/server/auth/limits";
import { clientIp, ipPrefix } from "@/server/auth/people";
import { answer, preflight, readJson } from "@/server/mcp/http";
import { parseRegistration, registrationAnswer } from "@/server/mcp/oauth";
import { registerClient } from "@/server/mcp/store";

/**
 * Dynamic client registration (RFC 7591). Any app may register: what it gets is a client id, and a
 * person still has to allow it. Every app is public (no secret). Apps nobody connects within a day
 * are swept away.
 */
export async function POST(req: Request): Promise<Response> {
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const ip = ipPrefix(clientIp(req.headers));
  const room = await take([
    { name: "oauth-register-ip-h", who: ip, limit: 200, windowSec: 3600 },
    { name: "oauth-register-all-h", who: "all", limit: 2000, windowSec: 3600 },
  ]);
  if (!room.ok)
    return answer(
      429,
      { error: "slow_down", error_description: "Too many registrations. Try again later." },
      { "retry-after": String(room.retryAfterSec) },
    );
  const r = parseRegistration(body);
  if (!r.ok) return answer(400, { error: r.error, error_description: r.message });
  await registerClient(r.client, ip);
  return answer(201, registrationAnswer(r.client, new Date()));
}

export const OPTIONS = () => preflight();
