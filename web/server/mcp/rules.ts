/**
 * Two of the MCP server's access rules, pure so they are tested on their own (web/test/
 * mcp-rules.test.ts): which records still collecting signatures a person may see, and what a
 * connection may do while orangecheck's list of ended sessions can't be read.
 */

/** Only records this person made or that wait on one of their keys, as on the site. */
export function visibleCollecting<R extends { created_by: string | null; needs: string[] }>(
  records: R[],
  personId: string,
  addresses: string[],
): R[] {
  const mine = new Set(addresses);
  return records.filter((r) => r.created_by === personId || r.needs.some((a) => mine.has(a)));
}

/** While orangecheck can't say whether the session was ended, a connection may only read. */
export function scopeWhile<S extends string>(scope: S[], ocStatus: string): S[] {
  return ocStatus === "unverified" ? scope.filter((x) => x === "read") : scope;
}
