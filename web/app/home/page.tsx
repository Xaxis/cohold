import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/server/auth/viewer";
import { myDrafts } from "@/server/drafts";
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
      <div className="spread">
        <div>
          <p className="kicker">Signed in as {v.name || v.email || "you"}</p>
          <h1 style={{ margin: 0 }}>Your ventures</h1>
        </div>
        <div className="row">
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
        <section className="card">
          <h2>Waiting for your signature</h2>
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {waiting.map((w) => (
              <li key={w.id} className="spread">
                <span>
                  <strong>{ASK[w.type] ?? w.type}</strong>{" "}
                  {w.name ? <span className="muted">· {w.name}</span> : null}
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
                <li key={x.id}>
                  <Link href={`/v/${x.slug}`}>
                    <strong>{x.name}</strong>
                  </Link>
                  {x.tagline ? (
                    <p className="small muted" style={{ margin: 0 }}>
                      {x.tagline}
                    </p>
                  ) : null}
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
