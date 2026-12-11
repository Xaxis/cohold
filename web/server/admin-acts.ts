/**
 * What the owner can do from /admin (and, for a few acts, from the operations console). Each act
 * is checked here, not in the page, and written to the audit log as "owner.<act>" under the
 * owner's person id. Nothing here can touch a signed record: the register only grows.
 */
import "server-only";
import { audit } from "./audit";
import { backfill, provision } from "./auth/connect";
import { endAllSessions, sweep } from "./auth/sessions";
import { pg } from "./db";
import { submitMissing, upgradeAnchors } from "./register/anchors";
import { checkpointAll } from "./register/witness";
import { setSetting } from "./settings";

export type Act =
  | { op: "sign_out"; person: string }
  | { op: "end_session"; person: string; session: string }
  | { op: "suspend"; person: string }
  | { op: "restore"; person: string }
  | { op: "connect"; person: string }
  | { op: "list_venture"; venture: string; listed: boolean }
  | { op: "signups"; open: boolean }
  | { op: "notice"; text: string; tone: "info" | "warn" }
  | { op: "job"; job: Job };

export const JOBS = [
  "anchors_submit",
  "anchors_upgrade",
  "checkpoints",
  "connect",
  "sweep",
] as const;
export type Job = (typeof JOBS)[number];

const PERSON = /^p_[A-Za-z0-9_-]{1,40}$/;

/** Parses an act from untrusted input; null when it isn't one. */
export function parseAct(x: Record<string, unknown>): Act | null {
  const person = typeof x.person === "string" && PERSON.test(x.person) ? x.person : null;
  switch (x.op) {
    case "sign_out":
    case "suspend":
    case "restore":
    case "connect":
      return person ? { op: x.op, person } : null;
    case "end_session":
      return person && typeof x.session === "string" && /^s_[A-Za-z0-9_-]{1,40}$/.test(x.session)
        ? { op: "end_session", person, session: x.session }
        : null;
    case "list_venture":
      return typeof x.venture === "string" &&
        /^[0-9a-f]{64}$/.test(x.venture) &&
        typeof x.listed === "boolean"
        ? { op: "list_venture", venture: x.venture, listed: x.listed }
        : null;
    case "signups":
      return typeof x.open === "boolean" ? { op: "signups", open: x.open } : null;
    case "notice":
      return typeof x.text === "string" && x.text.length <= 280
        ? { op: "notice", text: x.text.trim(), tone: x.tone === "warn" ? "warn" : "info" }
        : null;
    case "job":
      return JOBS.includes(x.job as Job) ? { op: "job", job: x.job as Job } : null;
    default:
      return null;
  }
}

export interface Done {
  ok: boolean;
  said: string;
  result?: unknown;
}

/** Runs one act as the owner. `owner` is the owner's person id, for the log and for self-checks. */
export async function runAct(owner: string, act: Act): Promise<Done> {
  const db = pg();
  const log = (detail: Record<string, unknown>) =>
    audit({ actor: owner, action: `owner.${act.op}`, detail });
  switch (act.op) {
    case "sign_out": {
      // Every browser session and every app they connected.
      const n = await endAllSessions(act.person);
      await log({ person: act.person, sessions: n });
      return {
        ok: true,
        said: `Signed out of ${String(n)} session${n === 1 ? "" : "s"}; their connected apps are cut off.`,
      };
    }
    case "end_session": {
      const r =
        await db`delete from cohold.sessions where id = ${act.session} and person_id = ${act.person}`;
      await log({ person: act.person, session: act.session });
      return {
        ok: r.count === 1,
        said: r.count ? "That session ended." : "That session had already ended.",
      };
    }
    case "suspend": {
      if (act.person === owner) return { ok: false, said: "You can't suspend yourself." };
      const r = await db`update cohold.people set suspended_at = now(), updated_at = now()
        where id = ${act.person} and suspended_at is null`;
      const n = await endAllSessions(act.person);
      await log({ person: act.person, sessions: n });
      return {
        ok: r.count === 1,
        said: r.count
          ? `Suspended, signed out of ${String(n)} session${n === 1 ? "" : "s"}, apps cut off.`
          : "Already suspended.",
      };
    }
    case "restore": {
      const r = await db`update cohold.people set suspended_at = null, updated_at = now()
        where id = ${act.person} and suspended_at is not null`;
      await log({ person: act.person });
      return {
        ok: r.count === 1,
        said: r.count ? "Restored: they can sign in again." : "Wasn't suspended.",
      };
    }
    case "connect": {
      await db`update cohold.people set connect_tries = 0, connect_tried_at = null where id = ${act.person}`;
      const r = await provision(act.person);
      await log({ person: act.person, result: r.result, reason: r.reason ?? null });
      const said = {
        made: "orangecheck made their identity.",
        had: "They already have an orangecheck identity.",
        off: "orangecheck Connect isn't set up.",
        refused: `orangecheck refused: ${r.reason ?? "unknown"}.`,
      }[r.result];
      return { ok: r.result === "made" || r.result === "had", said };
    }
    case "list_venture": {
      const r =
        await db`update cohold.ventures set listed = ${act.listed} where id = ${act.venture}`;
      await log({ venture: act.venture, listed: act.listed });
      return {
        ok: r.count === 1,
        said: act.listed
          ? "Listed in the directory again."
          : "Hidden from the directory. Its page and register stay public.",
      };
    }
    case "signups": {
      await setSetting("signups_open", act.open, owner);
      await log({ open: act.open });
      return {
        ok: true,
        said: act.open
          ? "Sign-ups are open."
          : "Sign-ups are closed. Existing accounts still sign in.",
      };
    }
    case "notice": {
      await setSetting("notice", act.text ? { text: act.text, tone: act.tone } : null, owner);
      await log({ text: act.text, tone: act.tone });
      return {
        ok: true,
        said: act.text ? "The notice is up on every page." : "The notice is down.",
      };
    }
    case "job": {
      const result =
        act.job === "anchors_submit"
          ? await submitMissing(40)
          : act.job === "anchors_upgrade"
            ? await upgradeAnchors(80, 300)
            : act.job === "checkpoints"
              ? await checkpointAll()
              : act.job === "connect"
                ? await backfill(25)
                : await sweep();
      await log({ job: act.job, result });
      return { ok: true, said: "Done.", result };
    }
  }
}
