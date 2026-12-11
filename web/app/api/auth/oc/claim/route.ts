import { claimLink } from "@/server/auth/connect";
import { readBody, refuse } from "@/server/auth/flow";
import { isFresh } from "@/server/auth/sessions";
import { apiViewer } from "@/server/auth/viewer";

/**
 * A claim link for the orangecheck identity Cohold made for the signed-in person, minted right
 * after a fresh sign-in (OC Connect asks for one): it takes them to ochk.app to make it theirs.
 */
export async function POST(req: Request) {
  const input = await readBody(req);
  if (input instanceof Response) return input;
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  if (!v.didConnect)
    return refuse(409, "no_identity", "Cohold hasn't made you an orangecheck identity yet.");
  if (!isFresh(v.session))
    return refuse(403, "not_fresh", "For your safety, sign in again, then claim it.");
  const r = await claimLink(v.personId);
  if (r.ok)
    return Response.json({ ok: true, url: r.url }, { headers: { "cache-control": "no-store" } });
  if (r.reason === "already_claimed")
    return refuse(
      409,
      "already_claimed",
      "You've claimed it already: sign in at ochk.app to see it.",
    );
  return refuse(
    503,
    "oc_unavailable",
    "orangecheck couldn't make a claim link. Try again in a minute.",
  );
}
