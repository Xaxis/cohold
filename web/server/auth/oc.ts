/**
 * Sign in with orangecheck: the browser gets a token from ochk.app's popup and posts it here.
 * The token must be bound to this site (audience), carry a revocation handle, and be used once.
 * A did we have not seen becomes a new person; signed in already, it links to that person.
 */
import { checkOcToken, revokeToken } from "@orangecheck/me-client/server";
import { audit } from "../audit";
import { pg } from "../db";
import { env, ocEnabled } from "../env";
import { json, readBody, refuse } from "./flow";
import { browserName, clientIp, ipPrefix } from "./people";
import { cookieFor, createSession, newPerson } from "./sessions";
import { optionalViewer } from "./viewer";

export async function ocSignIn(req: Request): Promise<Response> {
  if (!ocEnabled()) return refuse(503, "oc_off", "Sign in with orangecheck isn't set up yet.");
  const input = await readBody(req, 8192);
  if (input instanceof Response) return input;
  const token = typeof input.token === "string" ? input.token : "";
  if (!token) return refuse(400, "bad_request", "No token.");
  const checked = await checkOcToken(token, { audience: env().PUBLIC_ORIGIN });
  if (checked.status === "unavailable")
    return refuse(503, "oc_unavailable", "orangecheck can't be reached. Try again in a minute.");
  if (checked.status !== "valid" || !checked.session.rh)
    return refuse(401, "oc_invalid", "That sign-in didn't check out. Try again.");
  const s = checked.session;
  const exp = new Date((s.exp ?? Math.floor(Date.now() / 1000) + 3600) * 1000);
  const fresh = await pg()`
    insert into cohold.oc_tokens (jti, expires_at) values (${s.jti}, ${exp}) on conflict do nothing`;
  if (fresh.count === 0) return refuse(401, "oc_replayed", "That sign-in was already used.");
  // Our session replaces the token: end it at ochk.io so a copy is worth nothing.
  void revokeToken(token).catch(() => undefined);

  const viewer = await optionalViewer(req);
  const [known] = await pg()<
    { id: string }[]
  >`select id from cohold.people where did_oc = ${s.did_oc}`;
  let personId: string;
  let created = false;
  if (known) personId = known.id;
  else if (viewer && !viewer.didOc) {
    await pg()`update cohold.people set did_oc = ${s.did_oc}, updated_at = now() where id = ${viewer.personId}`;
    personId = viewer.personId;
  } else {
    personId = await newPerson();
    created = true;
    await pg()`update cohold.people set did_oc = ${s.did_oc},
      display_name = ${(s.name ?? "").slice(0, 80)} where id = ${personId}`;
  }
  const ip = ipPrefix(clientIp(req.headers));
  const { token: cookie, session } = await createSession(personId, null, {
    userAgent: browserName(req.headers.get("user-agent")),
    ipPrefix: ip,
  });
  await audit({
    actor: s.did_oc,
    action: created ? "auth.joined_oc" : "auth.signed_in_oc",
    detail: { ip },
  });
  return json(200, { ok: true, new_person: created }, [["set-cookie", cookieFor(cookie, session)]]);
}
