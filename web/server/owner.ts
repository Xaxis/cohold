/**
 * The site's owner: the accounts whose email or orangecheck did is listed in OWNER_EMAILS or
 * OWNER_DIDS. Only they open /admin and /api/admin; to anyone else both answer as if they did not
 * exist. Every owner act is written to the audit log under the owner's person id.
 */
import "server-only";
import { notFound } from "next/navigation";
import { getViewer, type Viewer } from "./auth/viewer";
import { env } from "./env";

const list = (s: string | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export function isOwner(v: Pick<Viewer, "email" | "didOc"> | undefined | null): boolean {
  if (!v) return false;
  const emails = list(env().OWNER_EMAILS);
  const dids = list(env().OWNER_DIDS);
  return (
    (!!v.email && emails.includes(v.email.toLowerCase())) ||
    (!!v.didOc && dids.includes(v.didOc.toLowerCase()))
  );
}

/** For owner pages: the owner, or a 404 for anyone else. */
export async function requireOwner(): Promise<Viewer> {
  const v = await getViewer();
  if (!v || !isOwner(v)) notFound();
  return v;
}

/** An owner act needs a sign-in from the last hour: a session copied later can't run the site. */
export const OWNER_FRESH_MS = 60 * 60 * 1000;
export const ownerFresh = (v: Viewer, now = Date.now()) =>
  now - v.session.createdAt.getTime() <= OWNER_FRESH_MS;
