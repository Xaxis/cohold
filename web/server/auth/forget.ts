/**
 * Deleting an account. Cohold forgets the person: their email and name, sessions, keys, drafts and
 * the invitations sent from them, connected apps, sign-in history, and the orangecheck identity it
 * made for them (OC Connect). Records they started that still collect signatures are withdrawn, so
 * nothing half-made waits on an account that is gone.
 *
 * Two things stay, because they were never Cohold's to take back: the records they signed, which are
 * public and permanent on their ventures' registers, and their keys. A passkey makes the same key
 * every time, and a wallet is theirs, so joining again with either signs for those ventures again.
 */
import { connectDelete } from "@orangecheck/me-client/server";
import { audit } from "../audit";
import { pg } from "../db";
import { env } from "../env";
import { json, readBody, refuse } from "./flow";
import { deletedMail, sendMail } from "./mail";
import { CLEAR_COOKIE, isFresh } from "./sessions";
import { apiViewer } from "./viewer";

/** What deleting did with the orangecheck identity Cohold made for the person. */
export type IdentityOutcome = "none" | "deleted" | "detached" | "retrying";

export async function deleteAccount(req: Request): Promise<Response> {
  const input = await readBody(req);
  if (input instanceof Response) return input;
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  if (!isFresh(v.session))
    return refuse(403, "not_fresh", "For your safety, sign in again, then delete your account.");
  if (input.confirm !== "delete") return refuse(400, "unconfirmed", "Type delete to confirm.");

  const id = v.personId;
  const gone = await pg().begin(async (tx) => {
    const withdrawn = await tx`update cohold.records set withdrawn_at = now()
      where created_by = ${id} and published_at is null and withdrawn_at is null`;
    // A formed venture keeps no link to a draft that is about to go.
    await tx`update cohold.ventures set draft_id = null
      where draft_id in (select id from cohold.drafts where owner_id = ${id})`;
    // Sign-in history: entries by the account, and email sign-ins, which name the address.
    await tx`delete from cohold.audit_log
      where actor = ${id} or (${v.email}::text is not null and actor = ${v.email})`;
    // Sessions, keys, challenges, drafts and their invitations, and connected apps go with the row.
    const [p] = await tx<{ email: string | null; did_connect: string | null }[]>`
      delete from cohold.people where id = ${id} returning email, did_connect`;
    if (!p) return null;
    await audit(
      { actor: id, action: "account.deleted", detail: { withdrawn: withdrawn.count } },
      tx,
    );
    return p;
  });
  if (!gone) return refuse(404, "gone", "This account is already deleted.");

  const identity = gone.did_connect ? await forgetIdentity(id, gone.did_connect) : "none";
  if (gone.email) {
    const origin = env().PUBLIC_ORIGIN;
    await sendMail(deletedMail(gone.email, origin, `deleted-${id}`)).catch((e: unknown) => {
      console.error("deleted mail failed", e instanceof Error ? e.message : e);
    });
  }
  return json(200, { ok: true, identity }, [["set-cookie", CLEAR_COOKIE]]);
}

/**
 * Deletes the orangecheck identity Cohold made for a deleted account. orangecheck deletes one nobody
 * claimed, and only detaches one the person claimed, which is theirs to keep. When orangecheck can't
 * be reached, the hourly cron tries again (`retryForgotten`).
 */
export async function forgetIdentity(
  personId: string,
  did: string,
  retry = false,
): Promise<IdentityOutcome> {
  const apiKey = env().OCHK_CONNECT_KEY;
  const r = apiKey
    ? await connectDelete({ apiKey, userId: personId }).catch(() => ({
        ok: false as const,
        reason: "unavailable",
      }))
    : ({ ok: false as const, reason: "no_key" } as const);
  if (r.ok || r.reason === "unknown_user") {
    const result = r.ok ? r.result : "already_deleted";
    await audit({ actor: personId, action: "oc.connect_deleted", detail: { did, result } });
    return result === "detached" ? "detached" : "deleted";
  }
  // Noted once: the retry finds it by this entry, and a later success closes it.
  if (!retry)
    await audit({ actor: personId, action: "oc.connect_left", detail: { did, reason: r.reason } });
  return "retrying";
}

/** Tries again to delete identities a deletion left at orangecheck, for up to 30 days. */
export async function retryForgotten(limit: number): Promise<{ deleted: number; left: number }> {
  if (!env().OCHK_CONNECT_KEY) return { deleted: 0, left: 0 };
  const due = await pg()<{ actor: string; did: string }[]>`
    select distinct on (a.actor) a.actor, a.detail->>'did' as did from cohold.audit_log a
     where a.action = 'oc.connect_left' and a.at > now() - interval '30 days'
       and not exists (select 1 from cohold.audit_log b
                        where b.action = 'oc.connect_deleted' and b.actor = a.actor)
     order by a.actor, a.at limit ${limit}`;
  let deleted = 0;
  for (const d of due) if ((await forgetIdentity(d.actor, d.did, true)) !== "retrying") deleted++;
  return { deleted, left: due.length - deleted };
}

/** What deleting would take with it, shown before anyone confirms. */
export async function footprint(personId: string): Promise<{ drafts: number; pending: number }> {
  const [r] = await pg()<{ drafts: number; pending: number }[]>`
    select (select count(*) from cohold.drafts
             where owner_id = ${personId} and status in ('editing', 'signing'))::int as drafts,
           (select count(*) from cohold.records
             where created_by = ${personId} and published_at is null and withdrawn_at is null)::int
             as pending`;
  return r ?? { drafts: 0, pending: 0 };
}
