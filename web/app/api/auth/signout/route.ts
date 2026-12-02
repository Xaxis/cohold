import { json, readBody } from "@/server/auth/flow";
import { CLEAR_COOKIE, endSessionByToken } from "@/server/auth/sessions";
import { readSessionCookie } from "@/server/auth/viewer";

export async function POST(req: Request) {
  const input = await readBody(req);
  if (input instanceof Response) return input;
  await endSessionByToken(readSessionCookie(req));
  return json(200, { ok: true }, [["set-cookie", CLEAR_COOKIE]]);
}
