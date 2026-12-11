/**
 * What a checked orangecheck sign-in does, as a pure function of who is asking. An orangecheck
 * identity maps to one Cohold account, found by that identity alone: never by an email or a name,
 * so nobody can set up an account for someone else's first sign-in. Linking one to the account
 * you are signed in to takes a fresh sign-in (minutes, not the session's age).
 */
export interface OcAsker {
  personId: string;
  didOc: string | null;
  fresh: boolean;
}

export type OcDecision =
  | { kind: "sign_in"; personId: string }
  | { kind: "link"; personId: string }
  | { kind: "join" }
  | { kind: "refuse"; status: number; error: string; message: string };

export function decideOc(input: {
  did: string;
  /** The account this identity already signs in to, if any. */
  known: string | null;
  viewer: OcAsker | null;
  link: boolean;
}): OcDecision {
  const { did, known, viewer, link } = input;
  if (!link) return known ? { kind: "sign_in", personId: known } : { kind: "join" };
  if (!viewer)
    return { kind: "refuse", status: 401, error: "signed_out", message: "Sign in first." };
  if (viewer.didOc === did) return { kind: "sign_in", personId: viewer.personId };
  if (!viewer.fresh)
    return {
      kind: "refuse",
      status: 403,
      error: "not_fresh",
      message: "For your safety, sign in again, then link orangecheck.",
    };
  if (viewer.didOc)
    return {
      kind: "refuse",
      status: 409,
      error: "already_linked",
      message: "This account already signs in with another orangecheck account. Unlink it first.",
    };
  if (known && known !== viewer.personId)
    return {
      kind: "refuse",
      status: 409,
      error: "did_taken",
      message: "That orangecheck account already signs in to a different Cohold account.",
    };
  return { kind: "link", personId: viewer.personId };
}
