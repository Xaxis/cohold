/** The venture directory: slugs, listings, and which ventures a person takes part in. */
import "server-only";
import { pg } from "./db";

export interface VentureRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  listed: boolean;
  lightning_address: string | null;
  lightning_set_at: Date | null;
  cosign_slug: string | null;
  cosign_title: string | null;
  cosign_goal_sats: number | null;
  cosign_settled_sats: number | null;
  cosign_imported_at: Date | null;
  formed_at: Date;
}

export async function findVenture(slugOrId: string): Promise<VentureRow | undefined> {
  const [v] = await pg()<VentureRow[]>`select * from cohold.ventures
    where slug = ${slugOrId.toLowerCase()} or id = ${slugOrId.toLowerCase()} limit 1`;
  return v;
}

export async function listedVentures(limit = 50): Promise<VentureRow[]> {
  return pg()<
    VentureRow[]
  >`select * from cohold.ventures where listed order by formed_at desc limit ${limit}`;
}

/** Listed ventures whose name, slug or tagline contains `q`, newest first. */
export async function searchVentures(q: string, limit = 20): Promise<VentureRow[]> {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return pg()<VentureRow[]>`select * from cohold.ventures
    where listed and (name ilike ${like} or slug ilike ${like} or tagline ilike ${like})
    order by formed_at desc limit ${limit}`;
}

/** Ventures whose published records name one of these addresses. */
export async function venturesOf(addresses: string[]): Promise<VentureRow[]> {
  if (addresses.length === 0) return [];
  return pg()<VentureRow[]>`
    select distinct v.* from cohold.ventures v
      join cohold.records r on r.venture = v.id and r.published_at is not null
     where exists (select 1 from unnest(${addresses}::text[]) a where position(a in r.body) > 0)
     order by v.formed_at desc`;
}

/** Records waiting for one of these addresses to sign. */
export async function waitingOn(addresses: string[]) {
  if (addresses.length === 0) return [];
  return pg()<
    { id: string; venture: string; type: string; created_at: Date; name: string | null }[]
  >`
    select r.id, r.venture, r.type, r.created_at, v.name from cohold.records r
      left join cohold.ventures v on v.id = r.venture
     where r.published_at is null and r.withdrawn_at is null and r.needs && ${addresses}::text[]
       and not exists (select 1 from cohold.stamps s where s.record_id = r.id and s.address = any(${addresses}::text[]))
     order by r.created_at desc limit 50`;
}
