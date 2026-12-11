/**
 * The order of an orangecheck sign-in, after the token itself has checked out: decide what it
 * does, refuse what the owner's settings refuse, and only then spend the token, so a refusal
 * leaves it usable for another try. Every write that follows is one step that either happens or
 * answers why not: a join that races another join for the same identity becomes a sign-in, and a
 * link that loses a race is refused instead of starting a session for an identity the account
 * doesn't hold. Pure: the database is behind `deps`, so the order is tested on its own.
 */
import { decideOc, type OcAsker } from "./oc-decide.ts";

export interface OcFlowDeps {
  /** True the first time this token is spent; false for a replay. */
  spend: (jti: string, expires: Date) => Promise<boolean>;
  /** Ends the token at orangecheck; never awaited for the answer. */
  revoke: () => void;
  known: (did: string) => Promise<string | null>;
  joinClosed: () => Promise<boolean>;
  suspended: (personId: string) => Promise<boolean>;
  /** Makes the account for this identity in one write; one that exists already is returned. */
  join: (did: string, name: string) => Promise<{ personId: string; created: boolean }>;
  /** Links the identity to an account that has none; false when nothing was changed. */
  link: (personId: string, did: string) => Promise<boolean>;
}

export type OcFlowResult =
  | { kind: "refuse"; status: number; error: string; message: string }
  | { kind: "session"; personId: string; joined: boolean; linked: boolean };

const refuse = (status: number, error: string, message: string): OcFlowResult => ({
  kind: "refuse",
  status,
  error,
  message,
});

export async function runOcSignIn(
  t: {
    did: string;
    name: string;
    jti: string;
    expires: Date;
    link: boolean;
    viewer: OcAsker | null;
  },
  deps: OcFlowDeps,
): Promise<OcFlowResult> {
  const d = decideOc({
    did: t.did,
    known: await deps.known(t.did),
    viewer: t.viewer,
    link: t.link,
  });
  if (d.kind === "refuse") return d;
  if (d.kind === "join" && (await deps.joinClosed()))
    return refuse(
      403,
      "signups_closed",
      "Cohold isn't taking new accounts right now. Try again later.",
    );
  if (d.kind !== "join" && (await deps.suspended(d.personId)))
    return refuse(403, "suspended", "This account is suspended.");
  // Spent only now: everything above could still refuse, and the person keeps their token.
  if (!(await deps.spend(t.jti, t.expires)))
    return refuse(401, "oc_replayed", "That sign-in was already used.");
  deps.revoke();
  if (d.kind === "join") {
    const j = await deps.join(t.did, t.name);
    return { kind: "session", personId: j.personId, joined: j.created, linked: false };
  }
  if (d.kind === "link") {
    if (!(await deps.link(d.personId, t.did)))
      return refuse(
        409,
        "link_raced",
        "This account was linked to orangecheck a moment ago. Reload the page to see which.",
      );
    return { kind: "session", personId: d.personId, joined: false, linked: true };
  }
  return { kind: "session", personId: d.personId, joined: false, linked: false };
}
