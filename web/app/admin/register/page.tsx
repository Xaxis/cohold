import type { Metadata } from "next";
import Link from "next/link";
import { register } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { Act } from "../Act";
import { ago } from "../time";

export const metadata: Metadata = { title: "Register" };
export const dynamic = "force-dynamic";

/** Hours from submission to a Bitcoin confirmation, binned for a histogram. */
const BINS = [
  [0, 2, "under 2 h"],
  [2, 4, "2 to 4 h"],
  [4, 8, "4 to 8 h"],
  [8, 24, "8 to 24 h"],
  [24, Number.POSITIVE_INFINITY, "over a day"],
] as const;

const JOBS = [
  ["anchors_submit", "Send unsent signatures to OpenTimestamps"],
  ["anchors_upgrade", "Check pending anchors against Bitcoin"],
  ["checkpoints", "Sign the witness checkpoints that are due"],
  ["connect", "Make missing orangecheck identities"],
  ["sweep", "Sweep ended sessions and used codes"],
] as const;

export default async function AdminRegister() {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const r = await register();
  const bins = BINS.map(([lo, hi, label]) => ({
    label,
    n: r.confirmDelays.filter((h) => h >= lo && h < hi).length,
  }));
  const top = Math.max(1, ...bins.map((b) => b.n));
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">Register</p>
          <h1>Anchors, witness and jobs</h1>
        </div>
      </header>

      <section className="kpis" aria-label="Anchors">
        <div className="kpi">
          <span className="kpi-label">Confirmed in Bitcoin</span>
          <span className="kpi-value">{r.byStatus.confirmed ?? 0}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Pending</span>
          <span className="kpi-value">{r.byStatus.pending ?? 0}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Not sent yet</span>
          <span className="kpi-value">{r.unanchored}</span>
          <span className="kpi-sub">signatures without an anchor</span>
        </div>
      </section>

      <div className="adm-split">
        <section className="panel" aria-labelledby="delay-h">
          <h2 id="delay-h">How long Bitcoin takes</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            From sending a signature to OpenTimestamps to seeing it in a block, for the last{" "}
            {r.confirmDelays.length} confirmed.
          </p>
          <ul className="hbars">
            {bins.map((b) => (
              <li key={b.label}>
                <span className="hb-label">{b.label}</span>
                <span className="hb-track">
                  <span className="hb-fill" style={{ width: `${String((b.n / top) * 100)}%` }} />
                </span>
                <b className="hb-n">{b.n}</b>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel" aria-labelledby="wit-h">
          <h2 id="wit-h">Witness checkpoints</h2>
          <ul className="plain-list">
            {r.checkpoints.map((c) => {
              const late = !c.last || Date.now() - new Date(c.last).getTime() > 3 * 86_400_000;
              return (
                <li key={c.slug}>
                  <Link href={`/v/${c.slug}`}>{c.name}</Link>{" "}
                  <span className={`pill${late ? " warn" : " ok"}`}>
                    {late ? "late" : "on time"}
                  </span>
                  <span className="small muted">
                    {" "}
                    {c.count} checkpoint{c.count === 1 ? "" : "s"}, last {ago(c.last)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="panel" aria-labelledby="jobs-h">
        <h2 id="jobs-h">Run now</h2>
        <p className="small muted" style={{ marginTop: 0 }}>
          The cron runs these every ten minutes. Run one now to see its answer.
        </p>
        <ul className="jobs">
          {JOBS.map(([job, label]) => (
            <li key={job}>
              <span>{label}</span>
              <Act act={{ op: "job", job }} label="Run" small busyLabel="Running…" />
            </li>
          ))}
        </ul>
      </section>

      <section className="panel" aria-labelledby="anch-h">
        <h2 id="anch-h">Latest anchors</h2>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Digest</th>
                <th scope="col">Venture</th>
                <th scope="col">Status</th>
                <th scope="col">Sent</th>
                <th scope="col">Block</th>
              </tr>
            </thead>
            <tbody>
              {r.anchors.map((a) => (
                <tr key={a.digest}>
                  <td className="mono small">{a.digest.slice(0, 16)}…</td>
                  <td className="small">
                    {a.venture ? <Link href={`/v/${a.venture}`}>{a.venture}</Link> : "-"}
                  </td>
                  <td>
                    <span className={`pill${a.status === "confirmed" ? " ok" : " warn"}`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="small">{ago(a.submittedAt)}</td>
                  <td className="mono small">{a.height ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
