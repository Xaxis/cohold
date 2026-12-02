/**
 * Who is looking. Pages and server actions use `getViewer`/`requireViewer`; API routes use
 * `apiViewer`. The proxy already turned away requests to signed-in areas without a live session,
 * so these are the second lock on the same door.
 */
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { pg } from "../db";
import { readCookie } from "./browser";
import { COOKIE, findSession, type Session } from "./sessions";

export interface Viewer {
  personId: string;
  email: string | null;
  name: string;
  didOc: string | null;
  /** Signing keys this person has proven they control. */
  addresses: string[];
  session: Session;
}

async function fromToken(token: string | undefined): Promise<Viewer | undefined> {
  const found = await findSession(token);
  if (!found) return undefined;
  const s = found.session;
  const [p] = await pg()<{ email: string | null; display_name: string; did_oc: string | null }[]>`
    select email, display_name, did_oc from cohold.people where id = ${s.personId}`;
  if (!p) return undefined;
  const keys = await pg()<{ address: string }[]>`
    select address from cohold.keys where person_id = ${s.personId} order by created_at`;
  return {
    personId: s.personId,
    email: p.email,
    name: p.display_name,
    didOc: p.did_oc,
    addresses: keys.map((k) => k.address),
    session: s,
  };
}

export const getViewer = cache(async (): Promise<Viewer | undefined> => {
  const jar = await cookies();
  return fromToken(jar.get(COOKIE)?.value);
});

export async function requireViewer(next?: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(next ? `/signin?next=${encodeURIComponent(next)}` : "/signin");
  return v;
}

export function readSessionCookie(req: Request): string | undefined {
  return readCookie(req, COOKIE);
}

/** For route handlers: the viewer, or a 401 response to return as-is. */
export async function apiViewer(req: Request): Promise<Viewer | Response> {
  const v = await fromToken(readSessionCookie(req));
  if (v) return v;
  return new Response(JSON.stringify({ error: "signed_out", message: "Sign in first." }), {
    status: 401,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** For route handlers that work signed out too. */
export async function optionalViewer(req: Request): Promise<Viewer | undefined> {
  return fromToken(readSessionCookie(req));
}
