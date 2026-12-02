/**
 * OpenTimestamps for signature digests: submitted when a stamp arrives, upgraded by the cron (and
 * opportunistically when a venture is read) until a Bitcoin block confirms each one.
 */
import "server-only";
import {
  CalendarsUnreadError,
  mempoolHeaderSource,
  type OtsProof,
  submitToCalendars,
  upgradeProof,
  verifiedAnchor,
} from "@orangecheck/stamp-ots";
import { pg } from "../db";

const headers = mempoolHeaderSource({ timeoutMs: 8000 });

export async function submitAnchor(digest: string): Promise<void> {
  const proof = await submitToCalendars(digest, { minSuccesses: 1, timeoutMs: 8000 });
  await pg()`
    insert into cohold.anchors (digest, ots, status)
    values (${digest}, ${pg().json(proof)}, 'pending')
    on conflict (digest) do nothing`;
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
