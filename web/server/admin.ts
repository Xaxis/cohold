/**
 * What the owner's console (/admin) reads. Every reader checks for the owner itself (a 404 for
 * anyone else), on top of each page's own check, so no page can forget; `waiting` alone is also
 * read by the operations console's signed requests, which carry no browser session.
 */
import "server-only";
import { pg } from "./db";
import { requireOwner } from "./owner";

const DAYS = 30;

export interface Series {
  /** One value per day, oldest first, ending today (UTC). */
  days: { day: string; n: number }[];
  total: number;
}

function series(rows: { day: string; n: number }[], days = DAYS): Series {
  const by = new Map(rows.map((r) => [r.day, Number(r.n)]));
  const out: { day: string; n: number }[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i),
    );
    const day = d.toISOString().slice(0, 10);
    out.push({ day, n: by.get(day) ?? 0 });
  }
  return { days: out, total: out.reduce((a, b) => a + b.n, 0) };
}

const perDay = (rows: { day: Date | string; n: number }[]) =>
  rows.map((r) => ({
    day: typeof r.day === "string" ? r.day.slice(0, 10) : r.day.toISOString().slice(0, 10),
    n: Number(r.n),
  }));

export interface Waiting {
  kind: string;
  id: string;
  title: string;
  at: string | null;
  href: string;
  tone: "warn" | "info";
}

export interface Overview {
  people: {
    total: number;
    new7d: number;
    active7d: number;
    suspended: number;
    email: number;
    oc: number;
    connect: number;
    connectPending: number;
  };
  ventures: { total: number; listed: number };
  register: {
    records: number;
    signatures: number;
    anchorsPending: number;
    anchorsConfirmed: number;
    oldestPending: string | null;
    unanchored: number;
    lastCheckpoint: string | null;
  };
  drafts: Record<string, number>;
  invitesOpen: number;
  backings: Record<string, number>;
  sessionsLive: number;
  joins: Series;
  signIns: Series;
  records: Series;
  waiting: Waiting[];
}

export async function overview(): Promise<Overview> {
  await requireOwner();
  const db = pg();
  const [p] = await db<
    {
      total: number;
      new7d: number;
      active7d: number;
      suspended: number;
      email: number;
      oc: number;
      connect: number;
      connect_pending: number;
      sessions: number;
    }[]
  >`select count(*)::int as total,
      count(*) filter (where created_at > now() - interval '7 days')::int as new7d,
      (select count(distinct person_id) from cohold.sessions
        where seen_at > now() - interval '7 days')::int as active7d,
      count(*) filter (where suspended_at is not null)::int as suspended,
      count(*) filter (where email is not null)::int as email,
      count(*) filter (where did_oc is not null)::int as oc,
      count(*) filter (where did_connect is not null)::int as connect,
      count(*) filter (where did_oc is null and did_connect is null)::int as connect_pending,
      (select count(*) from cohold.sessions
        where idle_until > now() and ends_at > now())::int as sessions
    from cohold.people`;
  const [r] = await db<
    {
      records: number;
      signatures: number;
      pending: number;
      confirmed: number;
      oldest: Date | null;
      unanchored: number;
      checkpoint: Date | null;
      ventures: number;
      listed: number;
      invites: number;
    }[]
  >`select (select count(*) from cohold.records)::int as records,
      (select count(*) from cohold.stamps)::int as signatures,
      (select count(*) from cohold.anchors where status = 'pending')::int as pending,
      (select count(*) from cohold.anchors where status = 'confirmed')::int as confirmed,
      (select min(submitted_at) from cohold.anchors where status = 'pending') as oldest,
      (select count(*) from cohold.stamps s
        where not exists (select 1 from cohold.anchors a where a.digest = s.digest))::int as unanchored,
      (select max(created_at) from cohold.records where type = 'checkpoint') as checkpoint,
      (select count(*) from cohold.ventures)::int as ventures,
      (select count(*) from cohold.ventures where listed)::int as listed,
      (select count(*) from cohold.invites where accepted_at is null)::int as invites`;
  const drafts = await db<{ status: string; n: number }[]>`
    select status, count(*)::int as n from cohold.drafts group by status`;
  const backings = await db<{ status: string; n: number }[]>`
    select status, count(*)::int as n from cohold.supporters group by status`;
  const joins = await db<{ day: Date; n: number }[]>`
    select date_trunc('day', created_at at time zone 'utc') as day, count(*)::int as n
      from cohold.people where created_at > now() - interval '30 days' group by 1`;
  const signIns = await db<{ day: Date; n: number }[]>`
    select date_trunc('day', at at time zone 'utc') as day, count(*)::int as n
      from cohold.audit_log
     where at > now() - interval '30 days' and action like 'auth.%'
       and (action like 'auth.signed_in%' or action like 'auth.joined%')
     group by 1`;
  const recs = await db<{ day: Date; n: number }[]>`
    select date_trunc('day', created_at at time zone 'utc') as day, count(*)::int as n
      from cohold.records where created_at > now() - interval '30 days' group by 1`;
  const overview: Overview = {
    people: {
      total: p?.total ?? 0,
      new7d: p?.new7d ?? 0,
      active7d: p?.active7d ?? 0,
      suspended: p?.suspended ?? 0,
      email: p?.email ?? 0,
      oc: p?.oc ?? 0,
      connect: p?.connect ?? 0,
      connectPending: p?.connect_pending ?? 0,
    },
    ventures: { total: r?.ventures ?? 0, listed: r?.listed ?? 0 },
    register: {
      records: r?.records ?? 0,
      signatures: r?.signatures ?? 0,
      anchorsPending: r?.pending ?? 0,
      anchorsConfirmed: r?.confirmed ?? 0,
      oldestPending: r?.oldest?.toISOString() ?? null,
      unanchored: r?.unanchored ?? 0,
      lastCheckpoint: r?.checkpoint?.toISOString() ?? null,
    },
    drafts: Object.fromEntries(drafts.map((d) => [d.status, d.n])),
    invitesOpen: r?.invites ?? 0,
    backings: Object.fromEntries(backings.map((b) => [b.status, b.n])),
    sessionsLive: p?.sessions ?? 0,
    joins: series(perDay(joins)),
    signIns: series(perDay(signIns)),
    records: series(perDay(recs)),
    waiting: [],
  };
  overview.waiting = await waitingList();
  return overview;
}

/** What needs the owner: each item says what, since when, and where to deal with it. */
export async function waiting(): Promise<Waiting[]> {
  await requireOwner();
  return waitingList();
}

/**
 * The same list for the owner's console, which has no browser session: it is reached only through
 * the console's signed requests (server/ops.ts), never from a page.
 */
export const waitingForConsole = (): Promise<Waiting[]> => waitingList();

async function waitingList(): Promise<Waiting[]> {
  const db = pg();
  const out: Waiting[] = [];
  const [a] = await db<{ n: number; oldest: Date | null }[]>`
    select count(*)::int as n, min(submitted_at) as oldest from cohold.anchors
     where status = 'pending' and submitted_at < now() - interval '12 hours'`;
  if (a && a.n > 0)
    out.push({
      kind: "anchors",
      id: "anchors-slow",
      title: `${String(a.n)} Bitcoin anchor${a.n === 1 ? "" : "s"} still pending after 12 hours`,
      at: a.oldest?.toISOString() ?? null,
      href: "/admin/register",
      tone: "warn",
    });
  const [u] = await db<{ n: number; oldest: Date | null }[]>`
    select count(*)::int as n, min(s.created_at) as oldest from cohold.stamps s
     where s.created_at < now() - interval '1 hour'
       and not exists (select 1 from cohold.anchors a where a.digest = s.digest)`;
  if (u && u.n > 0)
    out.push({
      kind: "anchors",
      id: "stamps-unanchored",
      title: `${String(u.n)} signature${u.n === 1 ? "" : "s"} not sent to OpenTimestamps yet`,
      at: u.oldest?.toISOString() ?? null,
      href: "/admin/register",
      tone: "warn",
    });
  const quiet = await db<{ slug: string; name: string; last: Date | null }[]>`
    select v.slug, v.name, (select max(r.created_at) from cohold.records r
                             where r.venture = v.id and r.type = 'checkpoint') as last
      from cohold.ventures v`;
  for (const v of quiet)
    if (!v.last || Date.now() - v.last.getTime() > 3 * 86_400_000)
      out.push({
        kind: "witness",
        id: `witness-${v.slug}`,
        title: v.last
          ? `The witness hasn't checkpointed ${v.name} for over 3 days`
          : `The witness has never checkpointed ${v.name}`,
        at: v.last?.toISOString() ?? null,
        href: "/admin/register",
        tone: "warn",
      });
  const stuck = await db<{ id: string; title: string; updated_at: Date }[]>`
    select id, coalesce(data->>'name', 'A draft') as title, updated_at from cohold.drafts
     where status = 'signing' and updated_at < now() - interval '7 days'
     order by updated_at limit 10`;
  for (const d of stuck)
    out.push({
      kind: "draft",
      id: `draft-${d.id}`,
      title: `${d.title} has waited a week for founders to sign`,
      at: d.updated_at.toISOString(),
      href: "/admin/ventures",
      tone: "info",
    });
  const [c] = await db<{ n: number }[]>`
    select count(*)::int as n from cohold.people
     where did_oc is null and did_connect is null and connect_tries >= 3`;
  if (c && c.n > 0)
    out.push({
      kind: "connect",
      id: "connect-refused",
      title: `${String(c.n)} account${c.n === 1 ? "" : "s"} without an orangecheck identity after 3 tries`,
      at: null,
      href: "/admin/people?filter=no-identity",
      tone: "info",
    });
  return out;
}

export interface PersonRow {
  id: string;
  name: string;
  email: string | null;
  didOc: string | null;
  didConnect: string | null;
  keys: number;
  sessions: number;
  createdAt: string;
  lastSeen: string | null;
  suspended: boolean;
  ventures: number;
}

export type PeopleFilter = "all" | "active" | "suspended" | "no-identity" | "email" | "oc";

export async function people(q: string, filter: PeopleFilter, limit = 200): Promise<PersonRow[]> {
  await requireOwner();
  const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await pg()<
    {
      id: string;
      display_name: string;
      email: string | null;
      did_oc: string | null;
      did_connect: string | null;
      keys: number;
      sessions: number;
      created_at: Date;
      last_seen: Date | null;
      suspended_at: Date | null;
      ventures: number;
    }[]
  >`select p.id, p.display_name, p.email, p.did_oc, p.did_connect, p.created_at, p.suspended_at,
      (select count(*) from cohold.keys k where k.person_id = p.id)::int as keys,
      (select count(*) from cohold.sessions s where s.person_id = p.id
         and s.idle_until > now() and s.ends_at > now())::int as sessions,
      (select max(seen_at) from cohold.sessions s where s.person_id = p.id) as last_seen,
      (select count(distinct r.venture) from cohold.stamps st join cohold.records r on r.id = st.record_id
        where st.person_id = p.id)::int as ventures
    from cohold.people p
    where (${q} = '' or p.id = ${q} or p.email ilike ${like} or p.display_name ilike ${like}
           or p.did_oc = ${q} or p.did_connect = ${q})
      and case ${filter}
        when 'suspended' then p.suspended_at is not null
        when 'no-identity' then p.did_oc is null and p.did_connect is null
        when 'email' then p.email is not null
        when 'oc' then p.did_oc is not null
        when 'active' then exists (select 1 from cohold.sessions s where s.person_id = p.id
                                    and s.seen_at > now() - interval '7 days')
        else true end
    order by p.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    name: r.display_name,
    email: r.email,
    didOc: r.did_oc,
    didConnect: r.did_connect,
    keys: r.keys,
    sessions: r.sessions,
    createdAt: r.created_at.toISOString(),
    lastSeen: r.last_seen?.toISOString() ?? null,
    suspended: !!r.suspended_at,
    ventures: r.ventures,
  }));
}

export interface PersonDetail extends PersonRow {
  connectTries: number;
  sessionList: {
    id: string;
    createdAt: string;
    seenAt: string;
    userAgent: string | null;
    ipPrefix: string | null;
    oc: boolean;
  }[];
  keyList: { address: string; kind: string; label: string; createdAt: string }[];
  ventureList: { slug: string; name: string; signatures: number }[];
  drafts: { id: string; title: string; status: string; updatedAt: string }[];
  activity: AuditRow[];
}

export async function person(id: string): Promise<PersonDetail | null> {
  await requireOwner();
  const [row] = await people(id, "all", 1);
  if (!row || row.id !== id) return null;
  const db = pg();
  const [extra] = await db<{ connect_tries: number }[]>`
    select connect_tries from cohold.people where id = ${id}`;
  const sessions = await db<
    {
      id: string;
      created_at: Date;
      seen_at: Date;
      user_agent: string | null;
      ip_prefix: string | null;
      oc_rh: string | null;
    }[]
  >`select id, created_at, seen_at, user_agent, ip_prefix, oc_rh from cohold.sessions
     where person_id = ${id} and idle_until > now() and ends_at > now() order by seen_at desc`;
  const keys = await db<{ address: string; kind: string; label: string; created_at: Date }[]>`
    select address, kind, label, created_at from cohold.keys where person_id = ${id} order by created_at`;
  const ventures = await db<{ slug: string; name: string; signatures: number }[]>`
    select v.slug, v.name, count(*)::int as signatures
      from cohold.stamps st join cohold.records r on r.id = st.record_id
      join cohold.ventures v on v.id = r.venture
     where st.person_id = ${id} group by v.slug, v.name order by v.name`;
  const drafts = await db<{ id: string; title: string; status: string; updated_at: Date }[]>`
    select id, coalesce(data->>'name', 'Untitled') as title, status, updated_at
      from cohold.drafts where owner_id = ${id} order by updated_at desc`;
  const actors = [id, row.email, row.didOc].filter((x): x is string => !!x);
  return {
    ...row,
    connectTries: extra?.connect_tries ?? 0,
    sessionList: sessions.map((s) => ({
      id: s.id,
      createdAt: s.created_at.toISOString(),
      seenAt: s.seen_at.toISOString(),
      userAgent: s.user_agent,
      ipPrefix: s.ip_prefix,
      oc: !!s.oc_rh,
    })),
    keyList: keys.map((k) => ({
      address: k.address,
      kind: k.kind,
      label: k.label,
      createdAt: k.created_at.toISOString(),
    })),
    ventureList: ventures,
    drafts: drafts.map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      updatedAt: d.updated_at.toISOString(),
    })),
    activity: await activity({ actors, person: id, limit: 60 }),
  };
}

export interface VentureRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  listed: boolean;
  formedAt: string;
  records: number;
  signatures: number;
  signers: number;
  lastRecord: string | null;
  lastCheckpoint: string | null;
  pending: number;
  backings: number;
}

export async function ventures(): Promise<VentureRow[]> {
  await requireOwner();
  const rows = await pg()<
    {
      id: string;
      slug: string;
      name: string;
      tagline: string;
      listed: boolean;
      formed_at: Date;
      records: number;
      signatures: number;
      signers: number;
      last_record: Date | null;
      last_checkpoint: Date | null;
      pending: number;
      backings: number;
    }[]
  >`select v.id, v.slug, v.name, v.tagline, v.listed, v.formed_at,
      (select count(*) from cohold.records r where r.venture = v.id)::int as records,
      (select count(*) from cohold.stamps s join cohold.records r on r.id = s.record_id
        where r.venture = v.id)::int as signatures,
      (select count(distinct s.address) from cohold.stamps s join cohold.records r on r.id = s.record_id
        where r.venture = v.id)::int as signers,
      (select max(created_at) from cohold.records r where r.venture = v.id and r.type <> 'checkpoint')
        as last_record,
      (select max(created_at) from cohold.records r where r.venture = v.id and r.type = 'checkpoint')
        as last_checkpoint,
      (select count(*) from cohold.anchors a join cohold.stamps s on s.digest = a.digest
         join cohold.records r on r.id = s.record_id
        where r.venture = v.id and a.status = 'pending')::int as pending,
      (select count(*) from cohold.supporters b where b.venture = v.id)::int as backings
    from cohold.ventures v order by v.formed_at desc`;
  return rows.map((v) => ({
    id: v.id,
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    listed: v.listed,
    formedAt: v.formed_at.toISOString(),
    records: v.records,
    signatures: v.signatures,
    signers: v.signers,
    lastRecord: v.last_record?.toISOString() ?? null,
    lastCheckpoint: v.last_checkpoint?.toISOString() ?? null,
    pending: v.pending,
    backings: v.backings,
  }));
}

export interface DraftRow {
  id: string;
  title: string;
  status: string;
  owner: string;
  ownerId: string;
  invites: number;
  accepted: number;
  updatedAt: string;
}

export async function drafts(): Promise<DraftRow[]> {
  await requireOwner();
  const rows = await pg()<
    {
      id: string;
      title: string;
      status: string;
      owner: string;
      owner_id: string;
      invites: number;
      accepted: number;
      updated_at: Date;
    }[]
  >`select d.id, coalesce(d.data->>'name', 'Untitled') as title, d.status, d.owner_id,
      coalesce(nullif(p.display_name, ''), p.email, p.id) as owner,
      (select count(*) from cohold.invites i where i.draft_id = d.id)::int as invites,
      (select count(*) from cohold.invites i where i.draft_id = d.id and i.accepted_at is not null)::int
        as accepted,
      d.updated_at
    from cohold.drafts d join cohold.people p on p.id = d.owner_id
    where d.status <> 'formed' order by d.updated_at desc limit 100`;
  return rows.map((d) => ({
    id: d.id,
    title: d.title,
    status: d.status,
    owner: d.owner,
    ownerId: d.owner_id,
    invites: d.invites,
    accepted: d.accepted,
    updatedAt: d.updated_at.toISOString(),
  }));
}

export interface RegisterHealth {
  anchors: {
    digest: string;
    status: string;
    submittedAt: string;
    checkedAt: string | null;
    height: number | null;
    venture: string | null;
  }[];
  byStatus: Record<string, number>;
  unanchored: number;
  checkpoints: { slug: string; name: string; last: string | null; count: number }[];
  confirmDelays: number[];
}

export async function register(): Promise<RegisterHealth> {
  await requireOwner();
  const db = pg();
  const anchors = await db<
    {
      digest: string;
      status: string;
      submitted_at: Date;
      checked_at: Date | null;
      height: number | null;
      slug: string | null;
    }[]
  >`select a.digest, a.status, a.submitted_at, a.checked_at, a.height, v.slug
      from cohold.anchors a
      left join cohold.stamps s on s.digest = a.digest
      left join cohold.records r on r.id = s.record_id
      left join cohold.ventures v on v.id = r.venture
     order by (a.status = 'pending') desc, a.submitted_at desc limit 60`;
  const by = await db<{ status: string; n: number }[]>`
    select status, count(*)::int as n from cohold.anchors group by status`;
  const [u] = await db<{ n: number }[]>`
    select count(*)::int as n from cohold.stamps s
     where not exists (select 1 from cohold.anchors a where a.digest = s.digest)`;
  const cps = await db<{ slug: string; name: string; last: Date | null; count: number }[]>`
    select v.slug, v.name, max(r.created_at) as last, count(r.id)::int as count
      from cohold.ventures v left join cohold.records r on r.venture = v.id and r.type = 'checkpoint'
     group by v.slug, v.name order by v.name`;
  const delays = await db<{ hours: number }[]>`
    select extract(epoch from (checked_at - submitted_at)) / 3600 as hours from cohold.anchors
     where status = 'confirmed' and checked_at is not null order by submitted_at desc limit 200`;
  return {
    anchors: anchors.map((a) => ({
      digest: a.digest,
      status: a.status,
      submittedAt: a.submitted_at.toISOString(),
      checkedAt: a.checked_at?.toISOString() ?? null,
      height: a.height,
      venture: a.slug,
    })),
    byStatus: Object.fromEntries(by.map((b) => [b.status, b.n])),
    unanchored: u?.n ?? 0,
    checkpoints: cps.map((c) => ({
      slug: c.slug,
      name: c.name,
      last: c.last?.toISOString() ?? null,
      count: c.count,
    })),
    confirmDelays: delays.map((d) => Number(d.hours)),
  };
}

export interface AuditRow {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  detail: Record<string, unknown> | null;
}

export async function activity(o: {
  action?: string;
  actor?: string;
  actors?: string[];
  person?: string;
  before?: number;
  limit?: number;
}): Promise<AuditRow[]> {
  await requireOwner();
  const limit = Math.min(o.limit ?? 80, 200);
  const action = o.action ? `${o.action.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : "%";
  const actor = o.actor ? `%${o.actor.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : "%";
  const actors = o.actors ?? [];
  const rows = await pg()<
    { id: string; at: Date; actor: string | null; action: string; detail: unknown }[]
  >`select id, at, actor, action, detail from cohold.audit_log
     where action like ${action}
       and coalesce(actor, '') like ${actor}
       and (${actors.length === 0} or actor = any(${actors}) or detail->>'person' = ${o.person ?? ""})
       and (${o.before ?? 0} = 0 or id < ${o.before ?? 0})
     order by id desc limit ${limit}`;
  return rows.map((r) => ({
    id: Number(r.id),
    at: r.at.toISOString(),
    actor: r.actor,
    action: r.action,
    detail: (r.detail as Record<string, unknown> | null) ?? null,
  }));
}

/** The action families in the log, for the filter. */
export async function actionFamilies(): Promise<{ family: string; n: number }[]> {
  await requireOwner();
  return pg()<{ family: string; n: number }[]>`
    select split_part(action, '.', 1) as family, count(*)::int as n from cohold.audit_log
     group by 1 order by 2 desc`;
}
