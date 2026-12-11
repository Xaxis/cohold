/**
 * Sign in with orangecheck: the browser gets a token from ochk.app's popup and posts it here.
 * The token must be bound to this site (audience), carry a revocation handle, meet the project's
 * "who can sign in" rule, and be used once; then it is ended at orangecheck and Cohold's own
 * session takes over, keeping the token's handle so "sign out everywhere" there ends it here.
 *
 * Posted with `link: true` from /key, it links the identity to the signed-in account instead
 * (oc-decide.ts has the rules). People who sign in this way are never given a Connect identity.
 */
import { checkOcToken, checkSignInRule, revokeToken } from "@orangecheck/me-client/server";
import { audit } from "../audit";
import { pg } from "../db";
import { env, ocEnabled } from "../env";
import { afterSignIn } from "./after-sign-in";
import { json, readBody, refuse } from "./flow";
import { decideOc } from "./oc-decide";
import { browserName, clientIp, ipPrefix } from "./people";
import { quietSignIn } from "./quiet";
import { cookieFor, createSession, isFresh, newPerson } from "./sessions";
import { apiViewer, optionalViewer } from "./viewer";

export async function ocSignIn(req: Request): Promise<Response> {
  if (!ocEnabled()) return refuse(503, "oc_off", "Sign in with orangecheck isn't set up yet.");
  const input = await readBody(req, 8192);
  if (input instanceof Response) return input;
  const token = typeof input.token === "string" ? input.token : "";
  const link = input.link === true;
  if (!token) return refuse(400, "bad_request", "No token.");
  const checked = await checkOcToken(token, { audience: env().PUBLIC_ORIGIN });
  if (checked.status === "unavailable")
    return refuse(503, "oc_unavailable", "orangecheck can't be reached. Try again in a minute.");
  if (checked.status !== "valid")
    return refuse(401, "oc_invalid", "That sign-in didn't check out. Try again.");
  const s = checked.session;
  // The handle "sign out everywhere" reaches this session by: a token without one is refused.
  const rh = s.rh;
  if (!rh) return refuse(401, "oc_invalid", "That sign-in didn't check out. Try again.");
  const rule = await checkSignInRule(s, { projectKey: env().OC_PROJECT_KEY });
  if (!rule.ok) return json(rule.status, { error: "oc_rule", ...rule.body });

  const exp = new Date((s.exp ?? Math.floor(Date.now() / 1000) + 3600) * 1000);
  const fresh = await pg()`
    insert into cohold.oc_tokens (jti, expires_at) values (${s.jti}, ${exp}) on conflict do nothing`;
  if (fresh.count === 0) return refuse(401, "oc_replayed", "That sign-in was already used.");
  // Cohold's session replaces the token: end it at orangecheck so a copy is worth nothing.
  void revokeToken(token).catch(() => undefined);

  const viewer = await optionalViewer(req);
  if (viewer instanceof Response) return viewer;
  const [known] = await pg()<{ id: string }[]>`
    select id from cohold.people where did_oc = ${s.did_oc}`;
  const decision = decideOc({
    did: s.did_oc,
    known: known?.id ?? null,
    viewer: viewer
      ? { personId: viewer.personId, didOc: viewer.didOc, fresh: isFresh(viewer.session) }
      : null,
    link,
  });
  if (decision.kind === "refuse") return refuse(decision.status, decision.error, decision.message);

  let personId: string;
  if (decision.kind === "join") {
    personId = await newPerson();
    await pg()`update cohold.people set did_oc = ${s.did_oc},
      display_name = ${(s.name ?? "").slice(0, 80)} where id = ${personId}`;
  } else {
    personId = decision.personId;
    if (decision.kind === "link")
      await pg()`update cohold.people set did_oc = ${s.did_oc}, updated_at = now()
        where id = ${personId} and did_oc is null`;
  }
  const ip = ipPrefix(clientIp(req.headers));
  const { token: cookie, session } = await createSession(personId, null, {
    userAgent: browserName(req.headers.get("user-agent")),
    ipPrefix: ip,
    oc: { rh, aud: env().PUBLIC_ORIGIN, iat: s.iat ?? Math.floor(Date.now() / 1000) },
  });
  const action = {
    join: "auth.joined_oc",
    sign_in: "auth.signed_in_oc",
    link: "auth.linked_oc",
  }[decision.kind];
  await audit({ actor: s.did_oc, action, detail: { ip, person: personId } });
  afterSignIn(personId, {
    joined: decision.kind === "join",
    via: "oc",
    quiet: quietSignIn(req, viewer?.email),
  });
  return json(
    200,
    { ok: true, new_person: decision.kind === "join", linked: decision.kind === "link" },
    [["set-cookie", cookieFor(cookie, session)]],
  );
}

/**
 * Unlinks orangecheck sign-in from the signed-in account, after a fresh sign-in, and only when the
 * account keeps another way in (an email or a key). Sessions started by orangecheck end with it.
 */
export async function ocUnlink(req: Request): Promise<Response> {
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  if (!v.didOc) return refuse(409, "not_linked", "This account has no orangecheck sign-in.");
  if (!isFresh(v.session))
    return refuse(403, "not_fresh", "For your safety, sign in again, then unlink orangecheck.");
  if (!v.email && v.addresses.length === 0)
    return refuse(
      409,
      "last_way_in",
      "orangecheck is your only way in. Add a key or sign in by email first.",
    );
  await pg()`update cohold.people set did_oc = null, updated_at = now() where id = ${v.personId}`;
  const ended = await pg()`
    delete from cohold.sessions where person_id = ${v.personId} and oc_rh is not null`;
  await audit({ actor: v.personId, action: "auth.unlinked_oc", detail: { ended: ended.count } });
  return json(200, { ok: true, signed_out: v.session.oc !== null });
}
