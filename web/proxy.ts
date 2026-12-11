/**
 * Every page and API passes through here.
 *
 * - Signed-in areas (/home, /drafts, /key, /new) redirect to /signin without a live session, and
 *   APIs outside the open list answer 401. Venture pages, records and the verifier are public.
 * - A server action must come from this site's own origin, on top of Next's own check.
 * - Every portal page gets a strict content security policy with a fresh nonce: only scripts Next
 *   itself renders run, so text a member typed cannot execute.
 * - Pages are served only on the host in PUBLIC_ORIGIN; any other host (the vercel.app alias, a
 *   deployment URL) redirects there. A passkey belongs to the host it was made on and a device key
 *   to that host's storage, so a key made anywhere else could never sign on Cohold.
 * - The MCP and OAuth endpoints for connected apps take no cookie and answer any origin: a bearer
 *   token, a one-use code or nothing at all (discovery). They pass straight through.
 */
import { type NextRequest, NextResponse } from "next/server";
import { COOKIE, findSession } from "./server/auth/sessions";
import { canonicalUrl } from "./server/canonical";
import { sha256 } from "./server/crypto";

/** Pages that need a session. Everything else is public. */
const PRIVATE_PAGES = /^\/(home|drafts|key|new)(\/|$)/;
/** APIs that work without a session. */
const OPEN_API: RegExp[] = [
  /^\/api\/auth\//,
  /^\/api\/cron\//,
  /^\/api\/health$/,
  // Signed by the owner's operations console, checked by the route itself.
  /^\/api\/owner$/,
  /^\/api\/witness$/,
  /^\/api\/records\/[0-9a-f]{64}$/,
  /^\/api\/ventures\/[a-z0-9-]+\/backings$/,
  /^\/api\/backings\/[0-9A-Za-z]{22}$/,
];

/** Endpoints for connected apps: /mcp, OAuth's token, registration and revocation, discovery. */
const MACHINE =
  /^\/(mcp|oauth\/(token|register|revoke)|\.well-known\/oauth-(protected-resource(\/mcp)?|authorization-server))$/;

// Live sessions seen recently, so most requests skip the database. Short enough that an ended
// session dies within half a minute; pages and actions check again on their own.
const recent = new Map<string, number>();
const FRESH_MS = 30_000;

async function live(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const key = sha256(token);
  const until = recent.get(key);
  if (until && until > Date.now()) return true;
  const found = await findSession(token);
  if (!found) {
    recent.delete(key);
    return false;
  }
  if (recent.size > 500) recent.clear();
  recent.set(key, Date.now() + FRESH_MS);
  return true;
}

/** `https` is false only when PUBLIC_ORIGIN is plain http (a production build checked locally). */
export function contentSecurityPolicy(nonce: string, dev: boolean, https = true): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    // The verifier reads block headers from a public explorer, in the visitor's own browser.
    `connect-src 'self' https://mempool.space https://blockstream.info${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https && !dev ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const ours = new Set([req.nextUrl.origin, process.env.PUBLIC_ORIGIN]);
  return !!origin && ours.has(origin) && req.headers.get("sec-fetch-site") !== "cross-site";
}

/**
 * The owner's console counts visits with a tracker served from this domain: these three paths go
 * to its OPS_ORIGIN, and nothing else does. The visitor's cookies are dropped on the way, so the
 * console never sees a Cohold session (the request is a same-origin load, so the browser sends
 * them). Without OPS_ORIGIN there is no tracker and these paths are 404s.
 */
const TRACKER = /^\/_o\/(s\.js|v\.js|e)$/;
export function trackerTarget(pathname: string, search: string, origin = process.env.OPS_ORIGIN) {
  const m = TRACKER.exec(pathname);
  const o = origin?.trim() ?? "";
  const ok =
    /^https:\/\/[a-z0-9.-]+$/.test(o) ||
    (process.env.NODE_ENV !== "production" && /^http:\/\/127\.0\.0\.1:\d+$/.test(o));
  return m && ok ? `${o}/${m[1]}${search}` : null;
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  const tracker = trackerTarget(pathname, search);
  if (tracker) {
    const headers = new Headers(req.headers);
    headers.delete("cookie");
    return NextResponse.rewrite(tracker, { request: { headers } });
  }

  const home = canonicalUrl(
    req.method,
    req.nextUrl,
    req.headers.get("host"),
    process.env.PUBLIC_ORIGIN,
  );
  if (home) return NextResponse.redirect(home, 308);
  if (MACHINE.test(pathname)) return NextResponse.next();

  if (req.method === "POST" && req.headers.has("next-action") && !sameOrigin(req)) {
    return NextResponse.json(
      { error: "cross_site", message: "This has to come from Cohold itself." },
      { status: 403 },
    );
  }

  const isApi = pathname.startsWith("/api/");
  const open = isApi ? OPEN_API.some((re) => re.test(pathname)) : !PRIVATE_PAGES.test(pathname);
  if (!open && !(await live(req.cookies.get(COOKIE)?.value))) {
    const isPage =
      req.method === "GET" && !pathname.startsWith("/api/") && !req.headers.has("next-action");
    if (isPage) {
      const url = req.nextUrl.clone();
      url.pathname = "/signin";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return NextResponse.json(
      { error: "signed_out", message: "Sign in first." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  if (isApi || pathname.endsWith(".json")) return NextResponse.next();
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = contentSecurityPolicy(
    nonce,
    process.env.NODE_ENV === "development",
    !(process.env.PUBLIC_ORIGIN ?? "https:").startsWith("http:"),
  );
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
