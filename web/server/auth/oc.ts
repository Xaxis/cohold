/**
 * Sign in with orangecheck: the browser gets a token from ochk.app's popup and sends it here in
 * `Authorization: Bearer`, the one place this route reads it from.
 * The token must be bound to this site (audience), carry a revocation handle, meet the project's
 * "who can sign in" rule, and be used once; then it is ended at orangecheck and Cohold's own
 * session takes over, keeping the token's handle so "sign out everywhere" there ends it here.
 *
 * Sent with `{"link": true}` from /key, it links the identity to the signed-in account instead
 * (oc-decide.ts has the rules). People who sign in this way are never given a Connect identity.
 */
import { checkOcToken, checkSignInRule, revokeToken } from "@orangecheck/me-client/server";
import { audit } from "../audit";
import { bearerOf } from "../bearer";
import { randomId, randomToken } from "../crypto";
import { pg } from "../db";
import { env, ocEnabled } from "../env";
import { signupsOpen } from "../settings";
import { afterSignIn } from "./after-sign-in";
import { json, readBody, refuse, suspended } from "./flow";
import { ocLinkedMail, sendMail } from "./mail";
import { runOcSignIn } from "./oc-flow";
import { browserName, clientIp, ipPrefix } from "./people";
import { quietSignIn } from "./quiet";
import { cookieFor, createSession, isFresh } from "./sessions";
import { apiViewer, optionalViewer } from "./viewer";

export async function ocSignIn(req: Request): Promise<Response> {
  if (!ocEnabled()) return refuse(503, "oc_off", "Sign in with orangecheck isn't set up yet.");
  const input = await readBody(req, 8192);
  if (input instanceof Response) return input;
  const token = bearerOf(req);
  const link = input.link === true;
  if (!token) return refuse(401, "oc_invalid", "No sign-in came with that. Reload and try again.");
  // The audience is this site's configured origin, never the request's Origin or Host.
  const checked = await checkOcToken(token, { audience: env().PUBLIC_ORIGIN });
  if (checked.status === "unavailable")
    return refuse(503, "oc_unavailable", "orangecheck can't be reached. Try again in a minute.", {
      reason: checked.reason,
    });
  if (checked.status !== "valid")
    return refuse(401, "oc_invalid", "That sign-in didn't check out. Try again.");
  const s = checked.session;
  // The handle "sign out everywhere" reaches this session by: a token without one is refused.
  const rh = s.rh;
  if (!rh) return refuse(401, "oc_invalid", "That sign-in didn't check out. Try again.");
  const rule = await checkSignInRule(s, { projectKey: env().OC_PROJECT_KEY });
  if (!rule.ok) return json(rule.status, { error: "oc_rule", ...rule.body });

  const viewer = await optionalViewer(req);
  if (viewer instanceof Response) return viewer;
  const did = s.did_oc;
  const result = await runOcSignIn(
    {
      did,
      name: (s.name ?? "").slice(0, 80),
      jti: s.jti,
      expires: new Date((s.exp ?? Math.floor(Date.now() / 1000) + 3600) * 1000),
      link,
      viewer: viewer
        ? { personId: viewer.personId, didOc: viewer.didOc, fresh: isFresh(viewer.session) }
        : null,
    },
    {
      spend: async (jti, expires) =>
        (
          await pg()`insert into cohold.oc_tokens (jti, expires_at) values (${jti}, ${expires})
            on conflict do nothing`
        ).count === 1,
      // Cohold's session replaces the token: end it at orangecheck so a copy is worth nothing.
      revoke: () => void revokeToken(token).catch(() => undefined),
      known: async (d) =>
        (await pg()<{ id: string }[]>`select id from cohold.people where did_oc = ${d}`)[0]?.id ??
        null,
      joinClosed: async () => !(await signupsOpen()),
      suspended: async (id) => !!(await suspended(id)),
      join: (d, name) => joinWithOc(d, name),
      link: async (id, d) => {
        try {
          const r = await pg()`update cohold.people set did_oc = ${d}, updated_at = now()
            where id = ${id} and did_oc is null`;
          return r.count === 1;
        } catch {
          return false; // another account took this identity a moment ago
        }
      },
    },
  );
  if (result.kind === "refuse") return refuse(result.status, result.error, result.message);
  const personId = result.personId;
  const ip = ipPrefix(clientIp(req.headers));
  const { token: cookie, session } = await createSession(personId, null, {
    userAgent: browserName(req.headers.get("user-agent")),
    ipPrefix: ip,
    oc: { rh, aud: env().PUBLIC_ORIGIN, iat: s.iat ?? Math.floor(Date.now() / 1000) },
  });
  const action = result.joined
    ? "auth.joined_oc"
    : result.linked
      ? "auth.linked_oc"
      : "auth.signed_in_oc";
  await audit({ actor: did, action, detail: { ip, person: personId } });
  // A new way into the account, like a new key: tell its owner (THREAT_MODEL T18).
  if (result.linked && viewer?.email) {
    const mail = ocLinkedMail(viewer.email, did, env().PUBLIC_ORIGIN, randomToken(16));
    await sendMail(mail).catch((e: unknown) =>
      console.error("link notice failed:", e instanceof Error ? e.message : e),
    );
  }
  afterSignIn(personId, {
    joined: result.joined,
    via: "oc",
    quiet: quietSignIn(req, viewer?.email),
  });
  return json(200, { ok: true, new_person: result.joined, linked: result.linked }, [
    ["set-cookie", cookieFor(cookie, session)],
  ]);
}

/** The account for a new orangecheck identity, made in one write; a racing join signs in. */
async function joinWithOc(
  did: string,
  name: string,
): Promise<{ personId: string; created: boolean }> {
  const id = `p_${randomId(14)}`;
  const [made] = await pg()<{ id: string }[]>`
    insert into cohold.people (id, did_oc, display_name) values (${id}, ${did}, ${name})
    on conflict (did_oc) do nothing returning id`;
  if (made) return { personId: made.id, created: true };
  const [had] = await pg()<{ id: string }[]>`select id from cohold.people where did_oc = ${did}`;
  if (!had) throw new Error("The orangecheck account vanished while joining.");
  return { personId: had.id, created: false };
}

/**
 * Unlinks orangecheck sign-in from the signed-in account, after a fresh sign-in, and only when the
 * account keeps another way in (an email or a key). Sessions started by orangecheck end with it.
 */
export async function ocUnlink(req: Request): Promise<Response> {
  const input = await readBody(req);
  if (input instanceof Response) return input;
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
  // Apps connected from an orangecheck session go with it.
  await pg()`update cohold.oauth_grants set revoked_at = now(), revoked_why = 'unlinked_oc'
    where person_id = ${v.personId} and oc_rh is not null and revoked_at is null`;
  await audit({ actor: v.personId, action: "auth.unlinked_oc", detail: { ended: ended.count } });
  return json(200, { ok: true, signed_out: v.session.oc !== null });
}
