import type { Metadata } from "next";
import { connectEnabled, env, ocEnabled } from "@/server/env";
import { requireOwner } from "@/server/owner";
import { getSettings } from "@/server/settings";
import { Act } from "../Act";
import { NoticeEditor } from "./NoticeEditor";

export const metadata: Metadata = { title: "System" };
export const dynamic = "force-dynamic";

export default async function AdminSystem() {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const s = await getSettings();
  const e = env();
  const parts: [string, boolean, string][] = [
    ["Email sign-in", !!e.RESEND_API_KEY, "Resend sends sign-in codes from cohold.space"],
    ["orangecheck sign-in", ocEnabled(), "The popup and sign out everywhere"],
    ["orangecheck identities", connectEnabled(), "Every account gets one through Connect"],
    ["Publication witness", !!e.WITNESS_KEY, "Checkpoints fix when records were public"],
    [
      "Operations console",
      !!(process.env.OPS_ORIGIN && process.env.OPS_ADMIN_KEY),
      "Counts, events and owner requests",
    ],
  ];
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">System</p>
          <h1>Switches and wiring</h1>
        </div>
      </header>

      <section className="panel switch-panel" aria-labelledby="signups-h">
        <div>
          <h2 id="signups-h">New accounts</h2>
          <p className="small muted" style={{ margin: 0 }}>
            {s.signupsOpen
              ? "Anyone can join. Close this to stop new accounts; everyone who has one still signs in."
              : "Closed: nobody new can join, by email, passkey or orangecheck. Existing accounts sign in as usual."}
          </p>
        </div>
        <span className={`stamp ${s.signupsOpen ? "ink" : "seal"}`}>
          {s.signupsOpen ? "Open" : "Closed"}
        </span>
        <Act
          act={{ op: "signups", open: !s.signupsOpen }}
          label={s.signupsOpen ? "Close sign-ups" : "Open sign-ups"}
          tone={s.signupsOpen ? "danger" : "primary"}
          confirm={s.signupsOpen ? "Stop new accounts from being made?" : undefined}
        />
      </section>

      <section className="panel" aria-labelledby="notice-h">
        <h2 id="notice-h">Notice on every page</h2>
        <p className="small muted" style={{ marginTop: 0 }}>
          A line at the top of every page: planned maintenance, a change people should know about.
        </p>
        <NoticeEditor text={s.notice?.text ?? ""} tone={s.notice?.tone ?? "info"} />
      </section>

      <section className="panel" aria-labelledby="wire-h">
        <h2 id="wire-h">Wiring</h2>
        <ul className="wires">
          {parts.map(([name, on, what]) => (
            <li key={name}>
              <span className={`pill${on ? " ok" : " warn"}`}>{on ? "on" : "off"}</span>
              <strong>{name}</strong>
              <span className="small muted">{what}</span>
            </li>
          ))}
        </ul>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Build <span className="mono">{process.env.COHOLD_BUILD ?? "dev"}</span> on{" "}
          {new URL(e.PUBLIC_ORIGIN).host}.
        </p>
      </section>
    </div>
  );
}
