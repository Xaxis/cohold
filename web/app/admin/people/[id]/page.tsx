import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { stamp } from "@/components/format";
import { Seal } from "@/components/Seal";
import { person } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { Act } from "../../Act";
import { Describe } from "../../Describe";
import { ago } from "../../time";

export const metadata: Metadata = { title: "A person" };
export const dynamic = "force-dynamic";

export default async function AdminPerson({ params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  const { id } = await params;
  if (!/^p_[A-Za-z0-9_-]{1,40}$/.test(id)) notFound();
  const p = await person(id);
  if (!p) notFound();
  const self = p.id === owner.personId;
  return (
    <div className="adm-page">
      <p className="small">
        <Link href="/admin/people">← People</Link>
      </p>
      <header className="adm-head person-head">
        <Seal hex={p.id} size={72} title={`Seal of ${p.id}`} />
        <div>
          <p className="kicker">{self ? "You" : "Person"}</p>
          <h1>{p.name || "No name yet"}</h1>
          <p className="mono small muted" style={{ margin: 0 }}>
            {p.id} · joined {stamp(p.createdAt)}
          </p>
        </div>
        {p.suspended ? <span className="stamp danger">Suspended</span> : null}
      </header>

      <section className="panel actions" aria-label="Act on this account">
        <Act
          act={{ op: "sign_out", person: p.id }}
          label={`Sign out everywhere (${String(p.sessions)})`}
          confirm={`End all ${String(p.sessions)} of their sessions?`}
        />
        {p.suspended ? (
          <Act act={{ op: "restore", person: p.id }} label="Restore" tone="primary" />
        ) : self ? null : (
          <Act
            act={{ op: "suspend", person: p.id }}
            label="Suspend"
            tone="danger"
            confirm="Suspend this account? They're signed out and can't sign in until you restore them. Their signed records stay."
          />
        )}
        {!p.didOc && !p.didConnect ? (
          <Act act={{ op: "connect", person: p.id }} label="Make their orangecheck identity" />
        ) : null}
      </section>

      <div className="adm-split">
        <section className="panel" aria-labelledby="facts-h">
          <h2 id="facts-h">Account</h2>
          <dl className="facts-list">
            <div>
              <dt>Email</dt>
              <dd>{p.email ?? "none"}</dd>
            </div>
            <div>
              <dt>orangecheck sign-in</dt>
              <dd className="mono">{p.didOc ?? "not linked"}</dd>
            </div>
            <div>
              <dt>Identity made by Cohold</dt>
              <dd className="mono">
                {p.didConnect ??
                  (p.didOc ? "not needed" : `not yet (${String(p.connectTries)} tries)`)}
              </dd>
            </div>
            <div>
              <dt>Last seen</dt>
              <dd>{ago(p.lastSeen)}</dd>
            </div>
          </dl>
        </section>
        <section className="panel" aria-labelledby="keys-h">
          <h2 id="keys-h">Signing keys</h2>
          {p.keyList.length ? (
            <ul className="keylist">
              {p.keyList.map((k) => (
                <li key={k.address}>
                  <Seal hex={k.address} size={28} />
                  <span>
                    <span className="pill">{k.kind}</span> <span className="hash">{k.address}</span>
                    <span className="small muted"> added {ago(k.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No keys yet.</p>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="sess-h">
        <h2 id="sess-h">Signed in now</h2>
        {p.sessionList.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Where</th>
                  <th scope="col">How</th>
                  <th scope="col">Started</th>
                  <th scope="col">Last seen</th>
                  <th scope="col">
                    <span className="sr-only">End</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.sessionList.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.userAgent ?? "Unknown browser"}
                      <span className="small muted mono"> {s.ipPrefix ?? ""}</span>
                    </td>
                    <td className="small">{s.oc ? "orangecheck" : "email or key"}</td>
                    <td className="small">{ago(s.createdAt)}</td>
                    <td className="small">{ago(s.seenAt)}</td>
                    <td>
                      <Act
                        act={{ op: "end_session", person: p.id, session: s.id }}
                        label="End"
                        small
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">No live sessions.</p>
        )}
      </section>

      <div className="adm-split">
        <section className="panel" aria-labelledby="vent-h">
          <h2 id="vent-h">Ventures they signed for</h2>
          {p.ventureList.length ? (
            <ul className="plain-list">
              {p.ventureList.map((v) => (
                <li key={v.slug}>
                  <Link href={`/v/${v.slug}`}>{v.name}</Link>
                  <span className="small muted">
                    {" "}
                    {v.signatures} signature{v.signatures === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">None yet.</p>
          )}
        </section>
        <section className="panel" aria-labelledby="drafts-h">
          <h2 id="drafts-h">Drafts</h2>
          {p.drafts.length ? (
            <ul className="plain-list">
              {p.drafts.map((d) => (
                <li key={d.id}>
                  {d.title} <span className="pill">{d.status}</span>
                  <span className="small muted"> {ago(d.updatedAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">None.</p>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="act-h">
        <h2 id="act-h">Their activity</h2>
        {p.activity.length ? (
          <ol className="feed">
            {p.activity.map((a) => (
              <li key={a.id}>
                <time dateTime={a.at}>{ago(a.at)}</time>
                <Describe row={a} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted small">Nothing logged.</p>
        )}
      </section>
    </div>
  );
}
