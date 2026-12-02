/** Shared checks for the backing routes. */
import "server-only";
import { refuse } from "./api";
import type { Viewer } from "./auth/viewer";
import { BackingError, seatedFounder } from "./backing";
import { findVenture, type VentureRow } from "./ventures";

/** The venture, if the viewer holds a founder seat in it now; else the refusal to send. */
export async function founderVenture(slug: string, v: Viewer): Promise<VentureRow | Response> {
  const venture = await findVenture(slug);
  if (!venture) return refuse(404, "not_found", "No such venture.");
  if (!(await seatedFounder(venture.id, v.addresses))) {
    return refuse(403, "not_founder", "Only a seated founder can change this.");
  }
  return venture;
}

export function backingRefusal(e: unknown): Response {
  if (e instanceof BackingError) return refuse(e.status, "refused", e.message);
  throw e;
}
