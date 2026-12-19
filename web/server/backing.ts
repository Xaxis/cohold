/**
 * Backing without owning: patrons' Lightning gifts and supporters imported from OC Cosign.
 *
 * Nothing here touches the register. A gift buys no shares and no say, and the venture page says
 * so. Each gift is shown with how sure Cohold is that it happened: "paid" means the founders'
 * provider reported it settled and returned a preimage that hashes to the invoice's payment hash.
 * That is the provider's word, not a proof to anyone else: whoever made the invoice knows its
 * preimage. Only the payer's wallet, which learns the preimage by paying, holds a real receipt.
 * "Received" means a seated founder says it arrived; Cosign imports are Cosign's word.
 */
import "server-only";
import { randomId } from "./crypto";
import { pg } from "./db";
import { checkPaid, invoiceFor, LightningError, payRequest } from "./lightning";
import { ventureView } from "./register/store";
import type { VentureRow } from "./ventures";

export interface Supporter {
  id: string;
  name: string;
  source: "cosign" | "patron";
  kinds: string[];
  amount_sats: number | null;
  note: string;
  status: "imported" | "open" | "paid" | "received" | "expired";
  payment_hash: string | null;
  preimage: string | null;
  paid_at: Date | null;
  created_at: Date;
}

export class BackingError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const MIN_GIFT = 1;
export const MAX_GIFT = 10_000_000;

/** Whether one of these addresses holds a founder seat in the venture right now. */
export async function seatedFounder(venture: string, addresses: string[]): Promise<boolean> {
  const view = await ventureView(venture);
  if (!view) return false;
  return view.now.seats.some((s) => s.status === "seated" && addresses.includes(s.address));
}

/** Supporters to show: imported, paid and received, newest first. */
export async function supportersOf(venture: string): Promise<Supporter[]> {
  return pg()<Supporter[]>`
    select id, name, source, kinds, amount_sats, note, status, payment_hash, preimage, paid_at,
      created_at
    from cohold.supporters
    where venture = ${venture} and status in ('imported', 'paid', 'received')
    order by coalesce(paid_at, created_at) desc
    limit 200`;
}

/** Gifts a seated founder has not confirmed and that no provider could prove. */
export async function unconfirmedGifts(venture: string): Promise<Supporter[]> {
  return pg()<Supporter[]>`
    select id, name, source, kinds, amount_sats, note, status, payment_hash, preimage, paid_at,
      created_at
    from cohold.supporters
    where venture = ${venture} and source = 'patron' and status in ('open', 'expired')
      and verify_url is null and created_at > now() - interval '30 days'
    order by created_at desc
    limit 50`;
}

export async function startGift(
  v: VentureRow,
  input: { amount: number; name: string; note: string },
  personId: string | null,
): Promise<{ id: string; invoice: string; expires_at: Date; provable: boolean }> {
  if (!v.lightning_address) {
    throw new BackingError(409, "This venture has not set a Lightning address yet.");
  }
  let inv: Awaited<ReturnType<typeof invoiceFor>>;
  try {
    inv = await invoiceFor(v.lightning_address, input.amount, input.note);
  } catch (e) {
    if (e instanceof LightningError) {
      throw new BackingError(502, `The founders' Lightning provider: ${e.message}.`);
    }
    throw e;
  }
  const id = randomId(22);
  await pg()`insert into cohold.supporters
    (id, venture, name, person_id, source, kinds, amount_sats, note, status, invoice, payment_hash,
     verify_url, expires_at)
    values (${id}, ${v.id}, ${input.name}, ${personId}, 'patron', ${["patron"]}, ${input.amount},
      ${input.note}, 'open', ${inv.pr}, ${inv.paymentHash}, ${inv.verifyUrl}, ${inv.expiresAt})`;
  return { id, invoice: inv.pr, expires_at: inv.expiresAt, provable: inv.verifyUrl !== null };
}

interface GiftRow extends Supporter {
  venture: string;
  invoice: string | null;
  verify_url: string | null;
  expires_at: Date | null;
  checked_at: Date | null;
}

/**
 * Where a gift stands. An open gift with a verify URL is rechecked with the provider, at most
 * every few seconds however often this is asked.
 */
export async function giftStatus(id: string) {
  const [g] = await pg()<GiftRow[]>`select * from cohold.supporters
    where id = ${id} and source = 'patron'`;
  if (!g) return undefined;
  let status = g.status;
  let preimage = g.preimage;
  if (status === "open" || (status === "expired" && g.verify_url)) {
    const [due] = await pg()<{ id: string }[]>`update cohold.supporters set checked_at = now()
      where id = ${id} and (checked_at is null or checked_at < now() - interval '3 seconds')
      returning id`;
    if (due && g.verify_url && g.payment_hash) {
      const proof = await checkPaid(g.verify_url, g.payment_hash).catch(() => null);
      if (proof) {
        await pg()`update cohold.supporters set status = 'paid', preimage = ${proof},
          paid_at = now() where id = ${id} and status in ('open', 'expired')`;
        status = "paid";
        preimage = proof;
      }
    }
    if (status === "open" && g.expires_at && g.expires_at.getTime() < Date.now()) {
      await pg()`update cohold.supporters set status = 'expired'
        where id = ${id} and status = 'open'`;
      status = "expired";
    }
  }
  return {
    id,
    venture: g.venture,
    status,
    amount_sats: g.amount_sats,
    invoice: status === "open" ? g.invoice : null,
    payment_hash: g.payment_hash,
    preimage,
    provable: g.verify_url !== null,
    expires_at: g.expires_at,
  };
}

/** A seated founder says a gift that no provider could prove has arrived. */
export async function markReceived(id: string, venture: string): Promise<boolean> {
  const rows = await pg()`update cohold.supporters set status = 'received', paid_at = now()
    where id = ${id} and venture = ${venture} and source = 'patron' and status in ('open', 'expired')
    returning id`;
  return rows.length === 1;
}

/** Sets where gifts go, after checking the address takes Lightning payments. */
export async function setLightningAddress(
  venture: string,
  address: string | null,
  personId: string,
): Promise<void> {
  if (address) {
    try {
      await payRequest(address);
    } catch (e) {
      if (e instanceof LightningError) throw new BackingError(422, `${address}: ${e.message}.`);
      throw e;
    }
  }
  await pg()`update cohold.ventures set lightning_address = ${address},
    lightning_set_by = ${personId}, lightning_set_at = now() where id = ${venture}`;
}

// --- OC Cosign -------------------------------------------------------------------------------

const COSIGN = "https://cosign.ochk.io";

interface CosignPage {
  project?: { slug?: unknown; title?: unknown };
  cosigners?: { id?: unknown; handle?: unknown; displayName?: unknown; kinds?: unknown }[];
  goalSats?: unknown;
  settledSats?: unknown;
}

/** The Cosign project slug in a link or a bare slug, or null. */
export function cosignSlug(input: string): string | null {
  const v = input.trim();
  const m = /^(?:https:\/\/cosign\.ochk\.io\/projects\/)?([a-z0-9][a-z0-9-]{1,80})\/?$/.exec(v);
  return m?.[1] ?? null;
}

/**
 * Imports a Cosign project's public cosigners. The project must link to this venture's page (in
 * any of its text or updates), which shows the person importing controls both.
 */

/**
 * Whether a page mentions one of these venture links as itself, not as the start of a longer slug
 * (/v/acme is not /v/acme-labs). Next escapes "/" as "\\/" inside its page data, so both spellings
 * count.
 */
export function mentions(raw: string, links: string[]): boolean {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return links.some((l) =>
    [l, l.replaceAll("/", "\\/")].some((form) => new RegExp(`${esc(form)}(?![a-z0-9-])`).test(raw)),
  );
}

export async function importCosign(
  v: VentureRow,
  input: string,
  origins: string[],
): Promise<{ title: string; imported: number }> {
  const slug = cosignSlug(input);
  if (!slug) throw new BackingError(422, "Paste the Cosign project's link.");
  let html: string;
  try {
    const res = await fetch(`${COSIGN}/projects/${slug}`, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { "user-agent": "Cohold" },
    });
    if (res.status === 404) throw new BackingError(404, "Cosign has no project at that link.");
    if (!res.ok) throw new BackingError(502, `Cosign answered ${String(res.status)}.`);
    html = await res.text();
  } catch (e) {
    if (e instanceof BackingError) throw e;
    throw new BackingError(502, "Cosign could not be reached. Try again in a minute.");
  }
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  let page: CosignPage;
  try {
    page = (JSON.parse(m?.[1] ?? "") as { props: { pageProps: CosignPage } }).props.pageProps;
  } catch {
    throw new BackingError(502, "Cosign's page has changed shape; the import needs updating.");
  }
  const raw = m?.[1] ?? "";
  const links = origins.map((o) => `${o}/v/${v.slug}`);
  if (!mentions(raw, links)) {
    throw new BackingError(
      403,
      `To show the project is yours, mention ${links[0]} in it on Cosign (in its traction, its ask or an update), then import again.`,
    );
  }
  const title = typeof page.project?.title === "string" ? page.project.title.slice(0, 120) : slug;
  const cosigners = (page.cosigners ?? []).filter(
    (c): c is { id: string; handle: string; displayName?: unknown; kinds?: unknown } =>
      typeof c.id === "string" && typeof c.handle === "string",
  );
  const sql = pg();
  for (const c of cosigners) {
    const name = (typeof c.displayName === "string" && c.displayName.trim()) || c.handle;
    const kinds = Array.isArray(c.kinds)
      ? c.kinds.filter((k): k is string => typeof k === "string" && /^[a-z]{2,12}$/.test(k))
      : [];
    await sql`insert into cohold.supporters
      (id, venture, name, source, kinds, note, status, external_id)
      values (${randomId(22)}, ${v.id}, ${name.slice(0, 80)}, 'cosign', ${kinds},
        ${`@${c.handle.slice(0, 60)} on Cosign`}, 'imported', ${c.id})
      on conflict (venture, source, external_id) do update set name = excluded.name,
        kinds = excluded.kinds, note = excluded.note`;
  }
  const n = (x: unknown) => (typeof x === "number" && Number.isSafeInteger(x) ? x : null);
  await sql`update cohold.ventures set cosign_slug = ${slug}, cosign_title = ${title},
    cosign_goal_sats = ${n(page.goalSats)}, cosign_settled_sats = ${n(page.settledSats)},
    cosign_imported_at = now() where id = ${v.id}`;
  return { title, imported: cosigners.length };
}
