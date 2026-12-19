/**
 * What the owner may ask of Cohold from outside (web/server/ops.ts `OwnerDeps`): how many people
 * there are, finding one, what waits on the owner, the sign-ups switch, and signing out,
 * suspending or restoring an account. The operations console asks through /api/owner; acts are
 * logged under "ops-console".
 */
import "server-only";
import { waitingForConsole } from "./admin";
import { runAct } from "./admin-acts";
import { loadPerson } from "./auth/viewer";
import { pg } from "./db";
import { env } from "./env";
import { isOwner } from "./mcp/owner";
import type { OwnerDeps } from "./ops";
import { getSettings } from "./settings";

/** Acts from the operations console are logged under this actor, not a person. */
const OPS = "ops-console";

export const ownerDeps: OwnerDeps = {
  now: () => Date.now(),
  async firstUse(nonce, until) {
    const r = await pg()`
      insert into cohold.used_nonces (nonce, expires_at) values (${nonce}, ${until})
      on conflict do nothing`;
    return r.count === 1;
  },
  async snapshot() {
    const [r] = await pg()<{ total: number; new_today: number; active_7d: number }[]>`
      select (select count(*) from cohold.people)::int as total,
             (select count(*) from cohold.people
               where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc')::int
               as new_today,
             (select count(distinct person_id) from cohold.sessions
               where seen_at > now() - interval '7 days')::int as active_7d`;
    return { total: r?.total ?? 0, newToday: r?.new_today ?? 0, active7d: r?.active_7d ?? 0 };
  },
  async people(q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = await pg()<
      {
        id: string;
        email: string | null;
        display_name: string;
        created_at: Date;
        last_seen: Date | null;
      }[]
    >`
      select p.id, p.email, p.display_name, p.created_at,
             (select max(seen_at) from cohold.sessions s where s.person_id = p.id) as last_seen
        from cohold.people p
       where p.id = ${q} or p.email ilike ${like} or p.display_name ilike ${like}
       order by p.created_at desc limit 25`;
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.display_name || null,
      createdAt: r.created_at.toISOString(),
      lastSeenAt: r.last_seen?.toISOString() ?? null,
    }));
  },
  acts: {
    sign_out: (person) => runAct(OPS, { op: "sign_out", person }).then((d) => d.said),
    suspend: async (person) => {
      // The console can't lock the owner out of their own site; that stays the owner's to do.
      const p = await loadPerson(person);
      if (p && isOwner(p))
        return "That's the owner's own account: it can't be suspended from here.";
      return (await runAct(OPS, { op: "suspend", person })).said;
    },
    restore: (person) => runAct(OPS, { op: "restore", person }).then((d) => d.said),
  },
  async waiting() {
    const origin = env().PUBLIC_ORIGIN;
    return (await waitingForConsole()).map((w) => ({
      kind: w.kind,
      id: w.id,
      title: w.title,
      at: w.at,
      url: `${origin}${w.href}`,
    }));
  },
  async switches() {
    const s = await getSettings();
    return [{ name: "signups_open", label: "New accounts can be made", on: s.signupsOpen }];
  },
  async flip(name, on) {
    if (name !== "signups_open") return "There's no such switch.";
    return (await runAct(OPS, { op: "signups", open: on })).said;
  },
  console: `${process.env.PUBLIC_ORIGIN ?? "https://cohold.space"}/admin`,
};
