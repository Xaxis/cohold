/**
 * Cohold's owner, for the MCP owner tools: an account whose email is in OWNER_EMAILS or whose
 * orangecheck did is in OWNER_DIDS (comma-separated, any case), the same lists the owner's console
 * reads. Asked again on every request, so taking someone off a list takes their owner tools away
 * at once.
 */

const list = (s: string | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export function isOwner(
  p: { email: string | null; didOc: string | null } | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!p) return false;
  const emails = list(env.OWNER_EMAILS);
  const dids = list(env.OWNER_DIDS);
  return (
    (!!p.email && emails.includes(p.email.toLowerCase())) ||
    (!!p.didOc && dids.includes(p.didOc.toLowerCase()))
  );
}
