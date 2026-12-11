/**
 * The site's owner: the accounts whose email or orangecheck did is listed in OWNER_EMAILS or
 * OWNER_DIDS. Only they open /admin and /api/admin; to anyone else both answer as if they did not
 * exist. Every owner act is written to the audit log under the owner's person id.
 */
import "server-only";
import { notFound } from "next/navigation";
import { getViewer, type Viewer } from "./auth/viewer";
import { isOwner as isOwnerOf } from "./mcp/owner";

/** The owner check itself lives with the MCP owner tools (pure, tested); both read the same lists. */
export function isOwner(v: Pick<Viewer, "email" | "didOc"> | undefined | null): boolean {
  return isOwnerOf(v ?? undefined);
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
