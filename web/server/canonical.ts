/**
 * Pages are served only on the host in PUBLIC_ORIGIN. A passkey belongs to the host it was made on
 * and a device key to that host's storage, so a key made on any other host (the vercel.app alias,
 * a deployment URL) could never sign on Cohold.
 */

/**
 * Where a page request on the wrong host belongs, or null when it should be served where it is.
 * `host` is the Host header the browser sent: it decides, so the canonical host never redirects.
 * `url` is Next's URL for the request, which carries the host Next believes it is serving (in dev,
 * its own address, with every loopback address called `localhost`). Next makes a redirect to that
 * same host relative, which would only loop, so such a request is served where it is. APIs answer
 * on any host, so cron calls and fetches from scripts keep working.
 */
export function canonicalUrl(
  method: string,
  url: URL,
  host: string | null,
  origin: string | undefined,
): URL | null {
  if (!origin || (method !== "GET" && method !== "HEAD") || url.pathname.startsWith("/api/"))
    return null;
  const home = new URL(origin);
  if ((host ?? url.host) === home.host || url.host === home.host) return null;
  return new URL(url.pathname + url.search, home);
}
