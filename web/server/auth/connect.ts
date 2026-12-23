/**
 * OC Connect (docs/DECISIONS.md D17): every Cohold account gets an orangecheck identity, made
 * server to server from the person's random id alone. Cohold sends orangecheck no email, no name,
 * nothing else, and asks nothing of the person: the identity is theirs to claim at ochk.app, from a
 * link they ask for on /key, or to ignore.
 *
 * Someone who signs in with orangecheck already has an identity, so they are never provisioned:
 * they would get a second one. A Connect identity never signs in; after a claim it is joined to the
 * person's own orangecheck account, whose did is a different one, so they link that on /key.
 *
 * A refusal or an outage never blocks Cohold's own sign-in: provisioning runs after the response,
 * and the cron retries anyone still without an identity, backing off up to a day between tries.
 * Deleting an account deletes its identity too (forget.ts), as the test cleanup
 * (scripts/forget-venture.ts) does for the test people it forgets.
 */
import { connectClaimLink, connectProvision } from "@orangecheck/me-client/server";
import { audit } from "../audit";
import { pg } from "../db";
import { env } from "../env";
import { forgetIdentity } from "./forget";

export type Provisioned = "made" | "had" | "off" | "refused";

/** Refusals that will answer the same for everyone else right now: stop the batch. */
const STOP = new Set([
  "daily_limit",
  "rate_limited",
  "invalid_api_key",
  "app_suspended",
  "unavailable",
]);

export async function provision(
  personId: string,
): Promise<{ result: Provisioned; reason?: string }> {
  const apiKey = env().OCHK_CONNECT_KEY;
  if (!apiKey) return { result: "off" };
  const [p] = await pg()<{ did_oc: string | null; did_connect: string | null }[]>`
    select did_oc, did_connect from cohold.people where id = ${personId}`;
  if (!p) return { result: "off" };
  if (p.did_oc || p.did_connect) return { result: "had" };
  const r = await connectProvision({ apiKey, userId: personId });
  if (!r.ok) {
    await pg()`update cohold.people set connect_tries = connect_tries + 1, connect_tried_at = now()
      where id = ${personId}`;
    await audit({ actor: personId, action: "oc.connect_refused", detail: { reason: r.reason } });
    return { result: "refused", reason: r.reason };
  }
  // Someone who linked orangecheck sign-in meanwhile keeps that did; this one is kept too, so it
  // can be deleted with the account.
  const kept =
    await pg()`update cohold.people set did_connect = ${r.did_oc}, connect_tried_at = now()
    where id = ${personId} and did_connect is null`;
  if (!kept.count) {
    // Deleted while orangecheck was making it (provisioning runs after a join's response): the
    // identity goes the way of the account rather than outlive it.
    const [still] = await pg()`select 1 from cohold.people where id = ${personId}`;
    if (!still) {
      await forgetIdentity(personId, r.did_oc);
      return { result: "off" };
    }
  }
  await audit({ actor: personId, action: "oc.connect_made", detail: { is_new: r.is_new } });
  return { result: "made" };
}

/** Provisions up to `limit` people still without an identity, oldest first, each after its backoff. */
export async function backfill(limit: number): Promise<{ made: number; refused: number }> {
  if (!env().OCHK_CONNECT_KEY) return { made: 0, refused: 0 };
  const due = await pg()<{ id: string }[]>`
    select id from cohold.people
    where did_oc is null and did_connect is null
      and (connect_tried_at is null
           or connect_tried_at < now() - make_interval(hours => least(power(2, least(connect_tries, 5)), 24)::int))
    order by created_at limit ${limit}`;
  let made = 0;
  let refused = 0;
  for (const { id } of due) {
    const r = await provision(id);
    if (r.result === "made") made++;
    if (r.result === "refused") {
      refused++;
      if (r.reason && STOP.has(r.reason)) break;
    }
  }
  return { made, refused };
}

export type ClaimLink = { ok: true; url: string } | { ok: false; reason: string };

/** A link that takes the person to ochk.app to make their Connect identity their own. */
export async function claimLink(personId: string): Promise<ClaimLink> {
  const apiKey = env().OCHK_CONNECT_KEY;
  if (!apiKey) return { ok: false, reason: "off" };
  const r = await connectClaimLink({ apiKey, userId: personId });
  if (!r.ok) return { ok: false, reason: r.reason };
  await audit({ actor: personId, action: "oc.claim_link" });
  return { ok: true, url: r.url };
}
