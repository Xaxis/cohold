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
import { isWrite, ocSessionStatus } from "./oc-ended";
import { COOKIE, endSession, findSession, type Session } from "./sessions";

/** Who a person is: what server modules need to act for them, with or without a browser. */
export interface Person {
  personId: string;
  email: string | null;
  name: string;
  /** The orangecheck identity this person signs in with, if they linked one. */
  didOc: string | null;
  /** The orangecheck identity Cohold made for them (OC Connect); it never signs in. */
  didConnect: string | null;
  /** Signing keys this person has proven they control. */
  addresses: string[];
}

/** A person signed in to this browser. */
export interface Viewer extends Person {
  session: Session;
}

/**
 * A person by id, with their keys; undefined when there is no such person, or the owner suspended
 * them: a suspended account is no one, to a browser session and to a connected app alike.
 */
export async function loadPerson(personId: string): Promise<Person | undefined> {
  const [p] = await pg()<
    {
      email: string | null;
      display_name: string;
      did_oc: string | null;
      did_connect: string | null;
      suspended_at: Date | null;
    }[]
  >`select email, display_name, did_oc, did_connect, suspended_at
      from cohold.people where id = ${personId}`;
  if (!p || p.suspended_at) return undefined;
  const keys = await pg()<{ address: string }[]>`
    select address from cohold.keys where person_id = ${personId} order by created_at`;
  return {
    personId,
    email: p.email,
    name: p.display_name,
    didOc: p.did_oc,
    didConnect: p.did_connect,
    addresses: keys.map((k) => k.address),
  };
}

/** orangecheck's list of ended sessions can't be read, and this request would change something. */
const WAIT = Symbol("wait");

async function fromToken(
  token: string | undefined,
  method = "GET",
): Promise<Viewer | undefined | typeof WAIT> {
  const found = await findSession(token);
  if (!found) return undefined;
  const s = found.session;
  if (s.oc) {
    const status = await ocSessionStatus(s.oc);
    if (status === "revoked") {
      await endSession(s.id, s.personId);
      return undefined;
    }
    if (status === "unverified" && isWrite(method)) return WAIT;
  }
  const p = await loadPerson(s.personId);
  return p ? { ...p, session: s } : undefined;
}

export const getViewer = cache(async (): Promise<Viewer | undefined> => {
  const jar = await cookies();
  const v = await fromToken(jar.get(COOKIE)?.value);
  return v === WAIT ? undefined : v;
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
  const v = await fromToken(readSessionCookie(req), req.method);
  if (v === WAIT) return wait();
  if (v) return v;
  return new Response(JSON.stringify({ error: "signed_out", message: "Sign in first." }), {
    status: 401,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** For route handlers that work signed out too; a 503 to return as-is while a write must wait. */
export async function optionalViewer(req: Request): Promise<Viewer | undefined | Response> {
  const v = await fromToken(readSessionCookie(req), req.method);
  return v === WAIT ? wait() : v;
}

function wait(): Response {
  return new Response(
    JSON.stringify({
      error: "oc_unavailable",
      message: "orangecheck can't be reached to check your session. Try again in a minute.",
    }),
    {
      status: 503,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "retry-after": "60",
      },
    },
  );
}
