import "server-only";
import pgLib from "pg";
import { env } from "./env";
import { createSql, type Sql } from "./sql";
import { SUPABASE_ROOT_CA } from "./supabase-ca";

declare global {
  // Reused across hot reloads in dev and across invocations of a warm function.
  var __coholdPool: pgLib.Pool | undefined;
  var __coholdSql: Sql | undefined;
}

// Scoped to this pool, so pg's global defaults stay as they are.
const types = new pgLib.TypeOverrides();
// Counts come back as numbers (bigint values here stay far below 2^53).
types.setTypeParser(pgLib.types.builtins.INT8, Number);
// Numeric amounts as numbers: nothing stored here needs more than 2^53.
types.setTypeParser(pgLib.types.builtins.NUMERIC, Number);
// Dates stay strings: a `date` column is a calendar day, not an instant.
types.setTypeParser(pgLib.types.builtins.DATE, (v: string) => v);

function pool(): pgLib.Pool {
  globalThis.__coholdPool ??= new pgLib.Pool({
    // Supabase's transaction pooler (port 6543). A local URL has no TLS; any other must present a
    // certificate that chains to Supabase's root and names the host.
    connectionString: env().DATABASE_URL,
    ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(env().DATABASE_URL)
      ? false
      : { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    application_name: "cohold-web",
    types,
  });
  return globalThis.__coholdPool;
}

/**
 * One connection of the pool's own, for code written against node-postgres directly because a
 * plain Node script shares it. A connection that saw an error is closed, not reused.
 */
export async function withClient<R>(fn: (client: pgLib.PoolClient) => Promise<R>): Promise<R> {
  const client = await pool().connect();
  let failed = false;
  try {
    return await fn(client);
  } catch (e) {
    failed = true;
    throw e;
  } finally {
    client.release(failed);
  }
}

/** Tagged-template SQL over the pool (sql.ts). */
export function pg(): Sql {
  globalThis.__coholdSql ??= createSql(pool());
  return globalThis.__coholdSql;
}
