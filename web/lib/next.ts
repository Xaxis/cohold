/**
 * Where to go after signing in: only a same-site path made of plain characters, so a link can't
 * send someone to another site. An OAuth request comes back here intact because it is written in
 * those characters (authorizePath in web/server/mcp/oauth.ts).
 */
export function safeNext(n: string | string[] | undefined): string {
  const v = Array.isArray(n) ? n[0] : n;
  return v && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : "/home";
}
