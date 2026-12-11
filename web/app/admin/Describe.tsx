import Link from "next/link";
import type { AuditRow } from "@/server/admin";

/** What an audit row means, in words: who did what, with the detail that matters. */
const WORDS: Record<string, string> = {
  "auth.code_sent": "A sign-in code was emailed",
  "auth.wrong_code": "A wrong sign-in code was tried",
  "auth.joined": "Joined by email",
  "auth.signed_in": "Signed in by email",
  "auth.joined_key": "Joined with a passkey",
  "auth.signed_in_key": "Signed in with a key",
  "auth.joined_oc": "Joined with orangecheck",
  "auth.signed_in_oc": "Signed in with orangecheck",
  "auth.linked_oc": "Linked orangecheck sign-in",
  "auth.unlinked_oc": "Unlinked orangecheck sign-in",
  "key.added": "Added a signing key",
  "draft.invited": "Invited a co-founder",
  "draft.joined": "Accepted an invitation",
  "oc.connect_made": "Got an orangecheck identity",
  "oc.connect_refused": "orangecheck refused an identity",
  "oc.claim_link": "Asked to claim their orangecheck identity",
  "owner.sign_out": "You signed someone out everywhere",
  "owner.end_session": "You ended a session",
  "owner.suspend": "You suspended an account",
  "owner.restore": "You restored an account",
  "owner.connect": "You retried an orangecheck identity",
  "owner.list_venture": "You changed a venture's listing",
  "owner.signups": "You changed sign-ups",
  "owner.notice": "You changed the site notice",
  "owner.job": "You ran a job",
};

const tone = (action: string) =>
  action.startsWith("owner.")
    ? "owner"
    : action === "auth.wrong_code" || action.endsWith("_refused")
      ? "warn"
      : action.startsWith("auth.joined")
        ? "join"
        : "plain";

export function Describe({ row }: { row: AuditRow }) {
  const d = row.detail ?? {};
  const person =
    typeof d.person === "string" ? d.person : row.actor?.startsWith("p_") ? row.actor : null;
  const facts = Object.entries(d)
    .filter(([k]) => k !== "person")
    .map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
  return (
    <span className={`said ${tone(row.action)}`}>
      <span className="said-what">{WORDS[row.action] ?? row.action}</span>
      {person ? (
        <Link href={`/admin/people/${person}`} className="said-who mono">
          {person}
        </Link>
      ) : row.actor ? (
        <span className="said-who mono">
          {row.actor.length > 34 ? `${row.actor.slice(0, 32)}…` : row.actor}
        </span>
      ) : null}
      {facts ? <span className="said-detail">{facts}</span> : null}
    </span>
  );
}
