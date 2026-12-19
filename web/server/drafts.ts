/**
 * Drafts: the charter builder's working copy, co-founder invitations, and freezing a draft into
 * the formation record every founder signs. Once that record is fully signed, the venture exists.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  type DraftData,
  draftProblems,
  formationFrom,
  newDraft,
  slugify,
  TAGLINE_MAX,
} from "../lib/draft";
import { audit } from "./audit";
import { type Rule, take } from "./auth/limits";
import { inviteMail, sendMail } from "./auth/mail";
import type { Person } from "./auth/viewer";
import { tipHeight } from "./chain";
import { randomId, randomToken, sha256 } from "./crypto";
import { pg } from "./db";
import { env } from "./env";
import { createRecord, RecordError, withdrawRecord } from "./register/store";
import { witnessAddress } from "./register/witness";

export interface Draft {
  id: string;
  owner_id: string;
  data: DraftData;
  status: "editing" | "signing" | "formed" | "abandoned";
  record_id: string | null;
  updated_at: Date;
}

export async function createDraft(v: Person): Promise<string> {
  const id = `d_${randomId(12)}`;
  const data = newDraft({
    person_id: v.personId,
    name: v.name,
    address: v.addresses[0] ?? null,
    witness: witnessAddress(),
  });
  await pg()`insert into cohold.drafts (id, owner_id, data) values (${id}, ${v.personId}, ${pg().json(data)})`;
  return id;
}

/** A draft its owner or one of its founders may see. */
export async function getDraft(id: string, v: Person): Promise<Draft | undefined> {
  const [d] = await pg()<Draft[]>`select id, owner_id, data, status, record_id, updated_at
    from cohold.drafts where id = ${id}`;
  if (!d) return undefined;
  const mine = d.owner_id === v.personId || d.data.founders.some((f) => f.person_id === v.personId);
  return mine ? d : undefined;
}

export async function myDrafts(v: Person): Promise<Draft[]> {
  return pg()<Draft[]>`select id, owner_id, data, status, record_id, updated_at from cohold.drafts
    where status in ('editing', 'signing')
      and (owner_id = ${v.personId} or data->'founders' @> ${pg().json([{ person_id: v.personId }])})
    order by updated_at desc`;
}

const MAX_BYTES = 64_000;

export async function saveDraft(id: string, v: Person, data: DraftData): Promise<Draft> {
  const d = await getDraft(id, v);
  if (!d || d.owner_id !== v.personId) throw new RecordError(404, "no such draft");
  if (d.status === "formed")
    throw new RecordError(409, "this venture is formed: change it by vote");
  if (JSON.stringify(data).length > MAX_BYTES) throw new RecordError(413, "the draft is too large");
  // Each founder's key is theirs to set: someone who joined keeps the key they chose, the owner's
  // row takes one of the owner's own keys, and a row nobody has joined has no key yet.
  const joined = new Map(d.data.founders.map((f) => [f.key, f]));
  const founders = data.founders.map((f) => {
    const was = joined.get(f.key);
    if (was?.person_id && was.person_id !== v.personId)
      return { ...f, person_id: was.person_id, address: was.address, email: was.email };
    if (was?.person_id === v.personId) {
      const address =
        f.address && v.addresses.includes(f.address) ? f.address : (v.addresses[0] ?? null);
      return { ...f, person_id: v.personId, address };
    }
    return { ...f, person_id: null, address: null, email: was?.email ?? f.email };
  });
  const next = { ...data, founders };
  // Saving what is already stored changes nothing, so it must not unlock a charter that founders
  // are signing and void their signatures. (jsonb reorders keys, so compare as values.)
  if (isDeepStrictEqual(JSON.parse(JSON.stringify(next)), d.data)) return d;
  // An edit takes back the charter out for signing. If the last founder signed it first, it can't:
  // the venture exists, and this draft is done.
  if (d.status === "signing" && d.record_id && !(await withdrawRecord(d.record_id, d.owner_id)))
    throw new RecordError(409, "every founder has signed: the venture is formed");
  // Only the draft as read: a lock that landed meanwhile has a record out for signing, and this
  // save must not cut that record off from its draft.
  const saved = await pg()`update cohold.drafts set data = ${pg().json(next)}, status = 'editing',
    record_id = null, updated_at = now()
    where id = ${id} and status = ${d.status} and record_id is not distinct from ${d.record_id}
    returning id`;
  if (saved.length !== 1)
    throw new RecordError(409, "the draft changed while saving: reload and try again");
  return { ...d, data: next, status: "editing", record_id: null };
}

/**
 * Each invitation mails a stranger from Cohold's own address, so it is limited like sign-in codes:
 * invitations per inviter, and mail per address invited, whichever account asks. The second limit
 * holds back only the mail: anyone may still invite that address and send the link themselves.
 */
export const inviteRules = (v: Person): Rule[] => [
  { name: "invite-h", who: v.personId, limit: 20, windowSec: 3600 },
];
const mailRules = (email: string): Rule[] => [
  { name: "invite-to-d", who: sha256(email), limit: 5, windowSec: 86_400 },
];

export async function inviteFounder(
  id: string,
  v: Person,
  founderKey: string,
  email: string,
): Promise<{ link: string; mailed: boolean }> {
  const d = await getDraft(id, v);
  if (!d || d.owner_id !== v.personId) throw new RecordError(404, "no such draft");
  const f = d.data.founders.find((x) => x.key === founderKey);
  if (!f) throw new RecordError(404, "no such founder");
  const taken = await take(inviteRules(v));
  if (!taken.ok)
    throw new RecordError(429, "That's a lot of invitations for one hour. Try again later.");
  const token = randomToken(24);
  await pg()`insert into cohold.invites (token_hash, draft_id, email, role, invited_by)
    values (${sha256(token)}, ${id}, ${email}, 'founder', ${v.personId})`;
  f.email = email;
  await pg()`update cohold.drafts set data = ${pg().json(d.data)}, updated_at = now() where id = ${id}`;
  const link = `${env().PUBLIC_ORIGIN}/invite/${token}`;
  let mailed = false;
  if (env().RESEND_API_KEY && (await take(mailRules(email))).ok) {
    const venture = d.data.name.trim() || "a new venture";
    const from = v.name || "Someone";
    const key = `invite-${sha256(token).slice(0, 24)}`;
    try {
      await sendMail(inviteMail(email, { from, venture, link }, env().PUBLIC_ORIGIN, key));
      mailed = true;
    } catch (e) {
      console.error("invite mail failed", e);
    }
  }
  await audit({ actor: v.personId, action: "draft.invited", detail: { draft: id } });
  return { link, mailed };
}

export async function inviteInfo(token: string) {
  const [i] = await pg()<
    { draft_id: string; email: string; person_id: string | null; accepted_at: Date | null }[]
  >`
    select draft_id, email, person_id, accepted_at from cohold.invites where token_hash = ${sha256(token)}`;
  if (!i) return undefined;
  const [d] = await pg()<{ data: DraftData; status: string; owner_id: string }[]>`
    select data, status, owner_id from cohold.drafts where id = ${i.draft_id}`;
  return d ? { ...i, draft: d } : undefined;
}

export async function acceptInvite(token: string, v: Person, address: string): Promise<string> {
  if (!v.addresses.includes(address)) throw new RecordError(400, "that key isn't yours");
  const info = await inviteInfo(token);
  if (!info) throw new RecordError(404, "no such invitation");
  if (info.person_id && info.person_id !== v.personId)
    throw new RecordError(409, "someone else accepted this invitation");
  // Accepting changes who the founders are, so it is only possible while the draft is being
  // edited. Once founders are signing, or the venture has formed, an invitation can't reopen it.
  if (info.draft.status !== "editing") {
    if (info.person_id === v.personId) return info.draft_id;
    throw new RecordError(
      409,
      info.draft.status === "signing"
        ? "the founders are already signing this charter: ask whoever invited you to reopen it"
        : "this draft is closed",
    );
  }
  const data = info.draft.data;
  const f = data.founders.find(
    (x) => x.email === info.email && (!x.person_id || x.person_id === v.personId),
  );
  if (!f) throw new RecordError(409, "this invitation was withdrawn");
  f.person_id = v.personId;
  f.address = address;
  if (!f.name.trim()) f.name = v.name;
  const saved = await pg()`update cohold.drafts set data = ${pg().json(data)}, updated_at = now()
    where id = ${info.draft_id} and status = 'editing' returning id`;
  if (saved.length !== 1) throw new RecordError(409, "the draft changed: reload and try again");
  await pg()`update cohold.invites set person_id = ${v.personId}, address = ${address}, accepted_at = now()
    where token_hash = ${sha256(token)}`;
  await audit({ actor: v.personId, action: "draft.joined", detail: { draft: info.draft_id } });
  return info.draft_id;
}

/** Turns the draft into its formation record, for every founder to sign. */
export async function freezeDraft(id: string, v: Person): Promise<string> {
  const d = await getDraft(id, v);
  if (!d || d.owner_id !== v.personId) throw new RecordError(404, "no such draft");
  // Locked already: any edit would have unlocked it, so the record out for signing still holds
  // these exact words. A second record would split the founders' signatures between two.
  if (d.status === "signing" && d.record_id) return d.record_id;
  if (d.status !== "editing") throw new RecordError(409, "this draft is closed");
  const problems = draftProblems(d.data);
  if (problems.length) throw new RecordError(400, problems.join(" "));
  const body = formationFrom(d.data, await tipHeight(), randomBytes(16).toString("hex"));
  const { record } = await createRecord(body, v.personId);
  // Only the draft as read is locked: if it changed meanwhile, or another lock won, this record
  // goes and nobody is asked to sign it.
  const locked = await pg()`update cohold.drafts set status = 'signing', record_id = ${record.id},
    updated_at = now() where id = ${id} and status = 'editing' and data = ${pg().json(d.data)}::jsonb
    returning id`;
  if (locked.length === 1) return record.id;
  await withdrawRecord(record.id, v.personId);
  throw new RecordError(409, "the draft changed while it was being locked: reload and try again");
}

/** Called when a formation record has every signature: the venture now exists. */
export async function onFormed(formationId: string): Promise<string> {
  const [existing] = await pg()<
    { slug: string }[]
  >`select slug from cohold.ventures where id = ${formationId}`;
  if (existing) return existing.slug;
  const [d] = await pg()<{ id: string; data: DraftData }[]>`
    select id, data from cohold.drafts where record_id = ${formationId}`;
  const [r] = await pg()<
    { body: string }[]
  >`select body from cohold.records where id = ${formationId}`;
  if (!r) throw new Error("no formation record");
  const name = (JSON.parse(r.body) as { name: string }).name;
  // The tagline isn't signed, so a long one is cut to fit rather than left to stop the venture
  // its founders just signed into being.
  const tagline = (d?.data.tagline ?? "").trim().slice(0, TAGLINE_MAX);
  let slug = slugify(name);
  for (let i = 0; ; i++) {
    const done = await pg()`insert into cohold.ventures (id, slug, name, tagline, draft_id)
      values (${formationId}, ${slug}, ${name}, ${tagline}, ${d?.id ?? null})
      on conflict do nothing`;
    if (done.count) break;
    // Two last signatures at once: the other one formed it.
    const [won] = await pg()<
      { slug: string }[]
    >`select slug from cohold.ventures where id = ${formationId}`;
    if (won) return won.slug;
    if (i === 5) throw new Error(`no free slug for ${slugify(name)}`);
    slug = `${slugify(name).slice(0, 27).replace(/-+$/, "")}-${randomId(4).toLowerCase()}`;
  }
  if (d) await pg()`update cohold.drafts set status = 'formed' where id = ${d.id}`;
  return slug;
}
