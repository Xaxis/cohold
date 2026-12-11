import { parseAct, runAct } from "@/server/admin-acts";
import { json, readBody, refuse } from "@/server/auth/flow";
import { apiViewer } from "@/server/auth/viewer";
import { isOwner, ownerFresh } from "@/server/owner";

/**
 * The owner's acts from /admin. Anyone who isn't the owner gets the 404 any unknown path gets; the
 * owner needs a sign-in from the last hour, and the post must come from cohold.space itself.
 */
export async function POST(req: Request) {
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  if (!isOwner(v)) return new Response("Not found", { status: 404 });
  if (!ownerFresh(v))
    return refuse(403, "not_fresh", "For your safety, sign in again before changing anything.");
  const input = await readBody(req, 4096);
  if (input instanceof Response) return input;
  const act = parseAct(input);
  if (!act) return refuse(400, "bad_request", "That isn't something the desk can do.");
  const done = await runAct(v.personId, act);
  return json(done.ok ? 200 : 409, done);
}
