/**
 * The owner's console counts visits with a tracker served from this domain: /_o/s.js, /_o/v.js and
 * /_o/e go to its OPS_ORIGIN, and nothing else does. The visitor's cookies are dropped on the way,
 * so the console never sees a Cohold session (the loads are same-origin, so the browser sends
 * them). Without OPS_ORIGIN there is no tracker and these paths are 404s. Pure, for the test.
 */
const TRACKER = /^\/_o\/(s\.js|v\.js|e)$/;

export function trackerRewrite(
  pathname: string,
  search: string,
  headers: Headers,
  origin = process.env.OPS_ORIGIN,
  production = process.env.NODE_ENV === "production",
): { url: string; headers: Headers } | null {
  const m = TRACKER.exec(pathname);
  const o = origin?.trim() ?? "";
  const ok =
    /^https:\/\/[a-z0-9.-]+$/.test(o) || (!production && /^http:\/\/127\.0\.0\.1:\d+$/.test(o));
  if (!m || !ok) return null;
  const out = new Headers(headers);
  out.delete("cookie");
  return { url: `${o}/${m[1]}${search}`, headers: out };
}
