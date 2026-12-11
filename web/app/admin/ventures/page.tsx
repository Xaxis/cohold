import type { Metadata } from "next";
import Link from "next/link";
import { Seal } from "@/components/Seal";
import { drafts, ventures } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { Act } from "../Act";
import { ago } from "../time";

export const metadata: Metadata = { title: "Ventures" };
export const dynamic = "force-dynamic";

export default async function AdminVentures() {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const [vs, ds] = await Promise.all([ventures(), drafts()]);
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">Ventures</p>
          <h1>Every register</h1>
        </div>
      </header>
      <div className="vgrid">
        {vs.map((v) => (
          <article key={v.id} className={`vcard${v.listed ? "" : " unlisted"}`}>
            <header>
              <Seal hex={v.id} size={54} />
              <div>
                <h2>
                  <Link href={`/v/${v.slug}`}>{v.name}</Link>
                </h2>
                <p className="small muted mono">/{v.slug}</p>
              </div>
              {v.listed ? null : <span className="stamp ink">Hidden</span>}
            </header>
            {v.tagline ? <p className="small">{v.tagline}</p> : null}
            <dl className="vstats">
              <div>
                <dt>Records</dt>
                <dd>{v.records}</dd>
              </div>
              <div>
                <dt>Signatures</dt>
                <dd>{v.signatures}</dd>
              </div>
              <div>
                <dt>Signers</dt>
                <dd>{v.signers}</dd>
              </div>
              <div>
                <dt>Backings</dt>
                <dd>{v.backings}</dd>
              </div>
            </dl>
            <p className="small muted">
              Formed {ago(v.formedAt)}. Last record {ago(v.lastRecord)}. Witness{" "}
              {ago(v.lastCheckpoint)}.
              {v.pending
                ? ` ${String(v.pending)} anchor${v.pending === 1 ? "" : "s"} pending.`
                : ""}
            </p>
            <footer>
              <Act
                act={{ op: "list_venture", venture: v.id, listed: !v.listed }}
                label={v.listed ? "Hide from the directory" : "List in the directory"}
                small
                confirm={
                  v.listed
                    ? "Hide it from /ventures? Its page, records and verification stay public."
                    : undefined
                }
              />
              <a className="btn ghost small" href={`/v/${v.slug}/bundle.json`}>
                Bundle
              </a>
            </footer>
          </article>
        ))}
      </div>

      <section className="panel" aria-labelledby="drafts-h">
        <h2 id="drafts-h">Drafts in progress</h2>
        {ds.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Venture</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Started by</th>
                  <th scope="col">Co-founders</th>
                  <th scope="col">Last change</th>
                </tr>
              </thead>
              <tbody>
                {ds.map((d) => (
                  <tr key={d.id}>
                    <td>{d.title}</td>
                    <td>
                      <span className={`pill${d.status === "signing" ? " seal" : ""}`}>
                        {d.status}
                      </span>
                    </td>
                    <td>
                      <Link href={`/admin/people/${d.ownerId}`}>{d.owner}</Link>
                    </td>
                    <td className="small">
                      {d.accepted} of {d.invites} accepted
                    </td>
                    <td className="small">{ago(d.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">No drafts in progress.</p>
        )}
      </section>
    </div>
  );
}
