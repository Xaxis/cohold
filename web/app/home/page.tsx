import type { Metadata } from "next";
import Link from "next/link";
import { Seal } from "@/components/Seal";
import { requireViewer } from "@/server/auth/viewer";
import { myDrafts } from "@/server/drafts";
import { isOwner } from "@/server/owner";
import { venturesOf, waitingOn } from "@/server/ventures";
import { SignOut } from "./SignOut";
import { StartVenture } from "./StartVenture";

export const metadata: Metadata = { title: "Your ventures" };

const ASK: Record<string, string> = {
  formation: "Sign the charter",
  issue: "Accept or record shares",
  proposal: "Sign the proposal",
  resolution: "Record a result",
  ballot: "Sign your ballot",
  rekey: "Confirm a key change",
  resign: "Confirm resignation",
  milestone: "Confirm a milestone",
  update: "Sign the update",
};

export default async function Home() {
  const v = await requireViewer("/home");
  const [ventures, drafts, waiting] = await Promise.all([
    venturesOf(v.addresses),
    myDrafts(v),
    waitingOn(v.addresses),
  ]);
  return (
    <div className="wrap stack">
      <div className="spread" style={{ alignItems: "end", marginBottom: 12 }}>
        <div>
          <p className="kicker">Signed in as {v.name || v.email || "you"}</p>
          <h1 style={{ margin: 0 }}>Your ventures</h1>
        </div>
        <div className="row">
          {isOwner(v) ? (
            <Link href="/admin" className="btn ghost">
              Owner's desk
            </Link>
          ) : null}
          <StartVenture />
          <SignOut />
        </div>
      </div>
      {v.addresses.length === 0 ? (
        <p className="note seal">
          You have no signing key yet. <Link href="/key">Make one</Link>: it takes a few seconds
          with a passkey.
        </p>
      ) : null}
      {waiting.length ? (
        <section className="card" style={{ borderColor: "var(--seal)" }}>
          <h2>Waiting for your signature</h2>
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {waiting.map((w) => (
              <li key={w.id} className="spread" style={{ alignItems: "center" }}>
                <span className="row" style={{ gap: 12 }}>
                  <Seal hex={w.id} size={32} />
                  <span>
                    <strong>{ASK[w.type] ?? w.type}</strong>{" "}
                    {w.name ? <span className="muted">· {w.name}</span> : null}
                  </span>
                </span>
                <Link className="btn small seal" href={`/r/${w.id}`}>
                  Review
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid two">
        <section className="card">
          <h2>Ventures</h2>
          {ventures.length ? (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {ventures.map((x) => (
                <li key={x.id} className="row" style={{ gap: 14, flexWrap: "nowrap" }}>
                  <Seal hex={x.id} size={48} />
                  <span>
                    <Link href={`/v/${x.slug}`}>
                      <strong>{x.name}</strong>
                    </Link>
                    {x.tagline ? (
                      <span className="small muted" style={{ display: "block" }}>
                        {x.tagline}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              None yet. Ventures you found or own show here.
            </p>
          )}
        </section>
        <section className="card">
          <h2>Drafts</h2>
          {drafts.length ? (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {drafts.map((d) => (
                <li key={d.id} className="spread">
                  <Link href={`/drafts/${d.id}`}>{d.data.name.trim() || "Untitled venture"}</Link>
                  <span className={`pill ${d.status === "signing" ? "seal" : ""}`}>{d.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              No drafts. Start a venture to write its charter.
            </p>
          )}
        </section>
      </div>
      <p className="small muted">
        <Link href="/key">Your name and keys</Link>
      </p>
    </div>
  );
}
