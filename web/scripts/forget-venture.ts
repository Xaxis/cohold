/**
 * Deletes a test venture and the test people who made it, so a run against the real database
 * leaves nothing behind. In one transaction: the venture's records and their stamps, the anchors of
 * those stamps, the venture and its draft; then the named people tied to it, with their drafts,
 * invitations, unformed formation records (and those records' stamps and anchors), audit entries
 * and the person (sessions, keys and challenges go with them). The room their joins took in the
 * join limits is given back.
 *
 *   node --env-file=.env web/scripts/forget-venture.ts <slug> [--people "Name A,Name B"] [--force]
 *
 * Run from the repository root. Names are not unique, so a named person is forgotten only when tied
 * to this venture: they signed or created one of its records, or own its draft or an unformed
 * draft. A person tied to any other venture is never forgotten. A slug that matches no venture is
 * not an error (a run that failed before its venture formed still has people to forget); then a
 * name must match one person only. Without --force it refuses a slug that doesn't start with
 * "browser-test" or "smoke-test", a name that matches several people when there is no venture, and
 * a person with an email or an orangecheck sign-in (a real account).
 *
 * After the commit, each forgotten person's orangecheck identity (OC Connect) is deleted too, with
 * OCHK_CONNECT_KEY; any it couldn't delete are printed, for orangecheck to purge.
 */
import { parseArgs } from "node:util";
import { connectDelete } from "@orangecheck/me-client/server";
import pg from "pg";
// Node 24 runs TypeScript by stripping types, so this script and the app pin the same root.
import { SUPABASE_ROOT_CA } from "../server/supabase-ca.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { people: { type: "string" }, force: { type: "boolean", default: false } },
});
const slug = positionals[0];
if (!slug || positionals.length > 1) {
  console.error(
    'usage: node --env-file=.env web/scripts/forget-venture.ts <slug> [--people "A,B"] [--force]',
  );
  process.exit(2);
}
if (!values.force && !/^(browser-test|smoke-test)/.test(slug)) {
  console.error(
    `forget-venture: refusing "${slug}": not a test venture (pass --force to override)`,
  );
  process.exit(2);
}
const names = (values.people ?? "")
  .split(",")
  .map((n) => n.trim())
  .filter(Boolean);

// A session connection (port 5432), like migrations: never the transaction pooler.
const url = process.env.MIGRATE_DATABASE_URL;
if (!url) throw new Error("MIGRATE_DATABASE_URL is not set");
if (/:6543\//.test(url)) throw new Error("Refusing the transaction pooler (port 6543).");
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const client = new pg.Client({
  connectionString: url,
  ssl: local ? false : { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
});

/** One column of a query's rows. */
async function ids(sql: string, params: unknown[], column = "id"): Promise<string[]> {
  return (await client.query(sql, params)).rows.map((r) => String(r[column]));
}
const done: string[] = [];
async function remove(table: string, where: string, params: unknown[]): Promise<void> {
  const n = (await client.query(`delete from cohold.${table} where ${where}`, params)).rowCount;
  if (n) done.push(`${String(n)} ${table}`);
}

/** Deletes the orangecheck identities Cohold made for people it just forgot. Never throws. */
async function forgetIdentities(people: { id: string; did: string }[]): Promise<void> {
  if (people.length === 0) return;
  const apiKey = process.env.OCHK_CONNECT_KEY;
  const left: string[] = [];
  const gone: string[] = [];
  for (const p of people) {
    const r = apiKey
      ? await connectDelete({ apiKey, userId: p.id }).catch((e: unknown) => ({
          ok: false as const,
          reason: e instanceof Error ? e.message : String(e),
        }))
      : { ok: false as const, reason: "no OCHK_CONNECT_KEY" };
    if (r.ok || r.reason === "unknown_user") gone.push(p.did);
    else left.push(`${p.did} (${r.reason})`);
  }
  // In full, so the run's output can tell orangecheck which accounts were a test run's.
  console.log(
    `forget-venture: deleted ${String(gone.length)} orangecheck identities${gone.length ? `: ${gone.join(" ")}` : ""}`,
  );
  if (left.length)
    console.log(`forget-venture: orangecheck identities left for purge: ${left.join(" ")}`);
}

/**
 * Each named person, and whether they are tied to the venture ($2, null when there is none) and
 * to any other venture: by a signature, a record they made, or a draft they own.
 */
const TIES = `
  select p.id, p.display_name as name, p.email is not null or p.did_oc is not null as real,
    exists (select 1 from cohold.stamps s join cohold.records r on r.id = s.record_id
             where s.person_id = p.id and r.venture = $2::text)
    or exists (select 1 from cohold.records r where r.created_by = p.id and r.venture = $2::text)
    or exists (select 1 from cohold.drafts d where d.owner_id = p.id
                and (d.status <> 'formed' or d.id = (select draft_id from cohold.ventures where id = $2::text)))
      as here,
    exists (select 1 from cohold.stamps s join cohold.records r on r.id = s.record_id
              join cohold.ventures v on v.id = r.venture
             where s.person_id = p.id and v.id is distinct from $2::text)
    or exists (select 1 from cohold.records r join cohold.ventures v on v.id = r.venture
                where r.created_by = p.id and v.id is distinct from $2::text)
    or exists (select 1 from cohold.drafts d join cohold.ventures v on v.draft_id = d.id
                where d.owner_id = p.id and v.id is distinct from $2::text)
      as elsewhere
    from cohold.people p where p.display_name = any($1)`;

await client.connect();
try {
  await client.query("begin");
  const [venture] = await ids("select id from cohold.ventures where slug = $1", [slug]);
  const named = (
    await client.query<{
      id: string;
      name: string;
      real: boolean;
      here: boolean;
      elsewhere: boolean;
    }>(TIES, [names, venture ?? null])
  ).rows;
  if (!venture && !values.force)
    for (const n of names) {
      const k = named.filter((p) => p.name === n).length;
      if (k > 1)
        throw new Error(
          `"${n}" names ${String(k)} people and no venture tells them apart (pass --force to override)`,
        );
    }
  const forgotten = named.filter((p) => !p.elsewhere && (venture ? p.here : true));
  const left = named.filter((p) => !forgotten.includes(p));
  if (forgotten.some((p) => p.real) && !values.force)
    throw new Error(
      "a named person has an email or orangecheck sign-in: not a test account (pass --force to override)",
    );
  const who = forgotten.map((p) => p.id);

  // The venture's register, and formation records these people froze that never formed.
  const ventures = [
    ...(venture ? [venture] : []),
    ...(await ids(
      `select id from cohold.records where type = 'formation' and created_by = any($1)
         and id not in (select id from cohold.ventures)`,
      [who],
    )),
  ];
  const records = await ids("select id from cohold.records where venture = any($1)", [ventures]);
  const digests = await ids(
    "select digest from cohold.stamps where record_id = any($1)",
    [records],
    "digest",
  );
  const drafts = await ids(
    "select id from cohold.drafts where owner_id = any($1) or id = (select draft_id from cohold.ventures where id = $2::text)",
    [who, venture ?? null],
  );
  // Give back the room each join took, if it still counts in the current window.
  const joins = await client.query<{ ip: string; at: Date }>(
    "select detail->>'ip' as ip, at from cohold.audit_log where action = 'auth.joined_key' and actor = any($1)",
    [who],
  );
  for (const j of joins.rows)
    for (const bucket of [`join-ip-h:${j.ip}`, "join-all-h:all"])
      await client.query(
        `update cohold.rate_limits set count = greatest(count - 1, 0)
          where bucket = $1 and reset_at > now() and reset_at - interval '1 hour' <= $2`,
        [bucket, j.at],
      );

  await remove("anchors", "digest = any($1)", [digests]);
  await remove("stamps", "record_id = any($1)", [records]);
  await remove("records", "id = any($1)", [records]);
  if (venture) {
    await remove("supporters", "venture = $1", [venture]);
    await remove("ventures", "id = $1", [venture]);
  }
  await remove("invites", "draft_id = any($1)", [drafts]);
  await remove("drafts", "id = any($1)", [drafts]);
  await remove("audit_log", "actor = any($1)", [who]);
  const identities = (
    await client.query<{ id: string; did: string }>(
      "select id, did_connect as did from cohold.people where id = any($1) and did_connect is not null",
      [who],
    )
  ).rows;
  await remove("people", "id = any($1)", [who]);
  await client.query("commit");
  await forgetIdentities(identities);
  console.log(
    `forget-venture: ${venture ? slug : `no venture "${slug}"`}; deleted ${done.join(", ") || "nothing"}`,
  );
  for (const p of left)
    console.log(
      `forget-venture: kept "${p.name}" (${p.elsewhere ? "tied to another venture" : `not tied to ${slug}`})`,
    );
} catch (e) {
  await client.query("rollback");
  console.error(`forget-venture: ${e instanceof Error ? e.message : String(e)}; nothing deleted`);
  process.exitCode = 1;
} finally {
  await client.end();
}
