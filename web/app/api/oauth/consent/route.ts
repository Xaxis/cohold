import { json, refuse, signedIn } from "@/server/api";
import { isFresh } from "@/server/auth/sessions";
import { env } from "@/server/env";
import { allow, checkAuthorize, deny, type Params, scopesGranted } from "@/server/mcp/oauth";
import { isOwner } from "@/server/mcp/owner";
import { findClient, oauthStore } from "@/server/mcp/store";

/**
 * The person's answer on /oauth/authorize. The request is checked again here, never trusted from
 * the page. Answers where to send the person: back to the app with a one-use code, or a refusal.
 * Connecting an app takes a sign-in from the last few minutes, like adding a key.
 */
export const POST = signedIn(async (v, input) => {
  if (!isFresh(v.session))
    return refuse(403, "not_fresh", "Sign in again to connect an app: it takes a fresh sign-in.");
  const raw = input.params && typeof input.params === "object" ? input.params : {};
  const params: Params = Object.fromEntries(
    Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const origin = env().PUBLIC_ORIGIN;
  const checked = checkAuthorize(params, await findClient(params.client_id), origin);
  if (!checked.ok) {
    if (checked.redirect) return json(200, { redirect: checked.redirect });
    return refuse(400, "bad_request", checked.message);
  }
  if (input.allow !== true)
    return json(200, { redirect: await deny(oauthStore, checked.req, v.personId, origin) });
  const scope = scopesGranted(checked.req.scope, { is: isOwner(v), ticked: input.owner === true });
  if (scope.length === 0)
    return refuse(403, "refused", "This app asked only for owner tools, and those aren't yours.");
  const url = await allow(
    oauthStore,
    checked.req,
    { personId: v.personId, oc: v.session.oc },
    scope,
    origin,
  );
  return json(200, { redirect: url });
});
