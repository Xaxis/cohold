import type { Metadata } from "next";
import Link from "next/link";
import { fmt } from "@/components/format";
import { activity, overview } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { Bars } from "./Bars";
import { Describe } from "./Describe";
import { ago } from "./time";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

function Tile({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: number | string;
  sub?: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{typeof value === "number" ? fmt(value) : value}</span>
      {sub ? <span className="kpi-sub">{sub}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className="kpi">
      {body}
    </Link>
  ) : (
    <div className="kpi">{body}</div>
  );
}

export default async function AdminOverview() {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const o = await overview();
  const recent = await activity({ limit: 12 });
  const ids = [
    ["email", "Email", o.people.email],
    ["oc", "orangecheck sign-in", o.people.oc],
    ["connect", "Identity made by Cohold", o.people.connect],
    ["pending", "No identity yet", o.people.connectPending],
  ] as const;
  const idTotal = Math.max(1, o.people.oc + o.people.connect + o.people.connectPending);
  const pipe = [
    ["editing", "Being drafted"],
    ["signing", "Being signed"],
    ["formed", "Formed"],
    ["abandoned", "Abandoned"],
  ] as const;
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">Overview</p>
          <h1>The desk</h1>
        </div>
        <p className="live">
          <span className="dot" aria-hidden="true" />
          {fmt(o.sessionsLive)} live session{o.sessionsLive === 1 ? "" : "s"}
        </p>
      </header>

      <section className={`needs${o.waiting.length ? "" : " clear"}`} aria-labelledby="needs-h">
        <div className="needs-head">
          <h2 id="needs-h">Needs you</h2>
          {o.waiting.length ? (
            <span className="stamp seal">{o.waiting.length} open</span>
          ) : (
            <span className="stamp ink">Clear</span>
          )}
        </div>
        {o.waiting.length ? (
          <ul>
            {o.waiting.map((w) => (
              <li key={w.id} className={w.tone}>
                <Link href={w.href}>{w.title}</Link>
                <span className="small muted">{w.at ? `since ${ago(w.at)}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Nothing waits on you: anchors are moving, the witness is checkpointing, and every
            account has its identity.
          </p>
        )}
      </section>

      <section className="kpis" aria-label="At a glance">
        <Tile
          label="People"
          value={o.people.total}
          sub={`${fmt(o.people.new7d)} new this week`}
          href="/admin/people"
        />
        <Tile
          label="Active this week"
          value={o.people.active7d}
          sub={o.people.suspended ? `${fmt(o.people.suspended)} suspended` : "none suspended"}
          href="/admin/people?filter=active"
        />
        <Tile
          label="Ventures"
          value={o.ventures.total}
          sub={`${fmt(o.ventures.listed)} listed`}
          href="/admin/ventures"
        />
        <Tile
          label="Signatures"
          value={o.register.signatures}
          sub={`on ${fmt(o.register.records)} records`}
          href="/admin/register"
        />
        <Tile
          label="Anchored to Bitcoin"
          value={o.register.anchorsConfirmed}
          sub={
            o.register.anchorsPending
              ? `${fmt(o.register.anchorsPending)} pending, oldest ${ago(o.register.oldestPending)}`
              : "none pending"
          }
          href="/admin/register"
        />
        <Tile
          label="Witness"
          value={o.register.lastCheckpoint ? ago(o.register.lastCheckpoint) : "never"}
          sub="last checkpoint"
          href="/admin/register"
        />
      </section>

      <section className="charts" aria-label="The last 30 days">
        <Bars days={o.joins.days} label="New accounts" unit="join" />
        <Bars days={o.signIns.days} label="Sign-ins" unit="sign-in" />
        <Bars days={o.records.days} label="Records" unit="record" />
      </section>

      <div className="adm-split">
        <section className="panel" aria-labelledby="ids-h">
          <h2 id="ids-h">Identity</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            How people sign in, and whether each has an orangecheck identity.
          </p>
          <div
            className="idbar"
            role="img"
            aria-label={ids.map((x) => `${x[1]}: ${String(x[2])}`).join(", ")}
          >
            {(["oc", "connect", "pending"] as const).map((k) => {
              const n =
                k === "oc"
                  ? o.people.oc
                  : k === "connect"
                    ? o.people.connect
                    : o.people.connectPending;
              return n ? (
                <span key={k} className={`idseg ${k}`} style={{ flexGrow: n / idTotal }} />
              ) : null;
            })}
          </div>
          <dl className="idlegend">
            {ids.map(([k, label, n]) => (
              <div key={k}>
                <dt>
                  <span className={`idkey ${k}`} aria-hidden="true" />
                  {label}
                </dt>
                <dd>{fmt(n)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel" aria-labelledby="pipe-h">
          <h2 id="pipe-h">Ventures in the making</h2>
          <ol className="pipe">
            {pipe.map(([k, label]) => (
              <li key={k} className={k}>
                <b>{fmt(o.drafts[k] ?? 0)}</b>
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <p className="small muted" style={{ marginBottom: 0 }}>
            {fmt(o.invitesOpen)} invitation{o.invitesOpen === 1 ? "" : "s"} not yet accepted
            {Object.keys(o.backings).length
              ? `; backings: ${Object.entries(o.backings)
                  .map(([s, n]) => `${String(n)} ${s}`)
                  .join(", ")}`
              : ""}
            .
          </p>
        </section>
      </div>

      <section className="panel" aria-labelledby="recent-h">
        <div className="panel-head">
          <h2 id="recent-h">Latest activity</h2>
          <Link href="/admin/activity" className="small">
            All activity
          </Link>
        </div>
        <ol className="feed">
          {recent.map((a) => (
            <li key={a.id}>
              <time dateTime={a.at}>{ago(a.at)}</time>
              <Describe row={a} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
