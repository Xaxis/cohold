import { pg } from "@/server/db";
import { answerOwner, type OwnerDeps } from "@/server/ops";

/** The owner contract (web/server/ops.ts): signed requests from the owner's operations console. */
const ownerDeps: OwnerDeps = {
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
  async signOut(personId) {
    const r = await pg()`delete from cohold.sessions where person_id = ${personId}`;
    return r.count;
  },
};

const handle = (req: Request) => answerOwner(req, ownerDeps);
export const GET = handle;
export const POST = handle;
