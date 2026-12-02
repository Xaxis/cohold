/**
 * OpenTimestamps for signature digests: submitted when a stamp arrives, upgraded by the cron (and
 * by the anchor cron every ten minutes) until a Bitcoin block confirms each one; the cron also
 * resubmits signatures whose first submission failed.
 */
import "server-only";
import { checkedHeaderSource } from "@cohold/protocol";
import {
  CalendarsUnreadError,
  type OtsProof,
  submitToCalendars,
  upgradeProof,
  verifiedAnchor,
} from "@orangecheck/stamp-ots";
import { pg } from "../db";

// Every header must carry real proof of work before it confirms an anchor.
const headers = checkedHeaderSource({ timeoutMs: 8000 });

export async function submitAnchor(digest: string): Promise<void> {
  const proof = await submitToCalendars(digest, { minSuccesses: 1, timeoutMs: 8000 });
  await pg()`
    insert into cohold.anchors (digest, ots, status)
    values (${digest}, ${pg().json(proof)}, 'pending')
    on conflict (digest) do nothing`;
}

/**
 * Submits the digests of stamps that have no proof yet: a submission that failed when the stamp
 * arrived (every calendar down, a timeout) is retried here, so no signature stays unanchored.
 */
export async function submitMissing(limit = 20): Promise<{ submitted: number; failed: number }> {
  const rows = await pg()<{ digest: string }[]>`
    select s.digest from cohold.stamps s
      left join cohold.anchors a on a.digest = s.digest
     where a.digest is null
     order by s.created_at limit ${limit}`;
  let submitted = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      await submitAnchor(r.digest);
      submitted += 1;
    } catch {
      failed += 1;
    }
  }
  return { submitted, failed };
}

/** Upgrades up to `limit` pending proofs not checked in the last `minAgeSec`; returns how many confirmed. */
export async function upgradeAnchors(
  limit = 25,
  minAgeSec = 600,
): Promise<{ checked: number; confirmed: number }> {
  const rows = await pg()<{ digest: string; ots: OtsProof }[]>`
    select digest, ots from cohold.anchors
     where status = 'pending'
       and (checked_at is null or checked_at < now() - make_interval(secs => ${minAgeSec}::int))
     order by checked_at nulls first limit ${limit}`;
  let confirmed = 0;
  for (const r of rows) {
    try {
      const next = await upgradeProof(r.ots, r.digest, { headerSource: headers });
      const anchor = await verifiedAnchor(next.proof, r.digest, headers);
      if (anchor) {
        confirmed += 1;
        await pg()`update cohold.anchors set ots = ${pg().json(next)}, status = 'confirmed',
          height = ${anchor.blockHeight}, block_hash = ${anchor.blockHash}, checked_at = now()
          where digest = ${r.digest}`;
      } else {
        await pg()`update cohold.anchors set ots = ${pg().json(next)}, checked_at = now()
          where digest = ${r.digest}`;
      }
    } catch (e) {
      if (!(e instanceof CalendarsUnreadError)) console.error("anchor upgrade", r.digest, e);
      await pg()`update cohold.anchors set checked_at = now() where digest = ${r.digest}`;
    }
  }
  return { checked: rows.length, confirmed };
}
