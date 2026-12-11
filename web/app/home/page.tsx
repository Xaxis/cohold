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
  const steps = [
    {
      done: !!v.name,
      title: "Choose the name you sign with",
      say: "It goes into every record you sign.",
      href: "/key",
      go: "Set your name",
    },
    {
      done: v.addresses.length > 0,
      title: "Make your signing key",
      say: "A Bitcoin key made on this device from a passkey. Cohold never sees it.",
      href: "/key",
      go: "Make a key",
    },
    {
      done: ventures.length > 0 || drafts.length > 0,
      title: "Start or join a venture",
      say: "Write a charter with your co-founders, or accept an invitation.",
      href: null,
      go: null,
    },
  ];
  const ready = steps.every((x) => x.done);
  const stage: Record<string, [string, number]> = {
    editing: ["Being drafted", 1],
    signing: ["Being signed", 2],
    formed: ["Formed", 3],
    abandoned: ["Abandoned", 0],
  };
  return (
    <div className="wrap mdesk">
      <header className="md-head">
        <Seal hex={v.personId} size={96} label={(v.name || "COHOLD").toUpperCase()} />
        <div className="md-who">
          <p className="kicker">Your desk</p>
          <h1>{v.name || "Welcome to Cohold"}</h1>
          <p className="muted small">
            {v.email ?? (v.didOc ? "Signed in with orangecheck" : "Signed in with a passkey")}
            {" · "}
            {v.addresses.length} signing key{v.addresses.length === 1 ? "" : "s"}
            {" · "}
            <Link href="/key">Name, keys and identity</Link>
          </p>
        </div>
        <div className="row md-acts">
          {isOwner(v) ? (
            <Link href="/admin" className="btn ghost">
              Owner's desk
            </Link>
          ) : null}
          <StartVenture />
          <SignOut />
        </div>
      </header>

      {ready ? null : (
        <section className="md-path" aria-labelledby="path-h">
          <h2 id="path-h" className="sr-only">
            Getting started
          </h2>
          <ol>
            {steps.map((x, i) => (
              <li key={x.title} className={x.done ? "done" : ""}>
                <span className="md-step" aria-hidden="true">
                  {x.done ? "✓" : i + 1}
                </span>
                <span className="md-step-body">
                  <strong>{x.title}</strong>
                  <span className="small muted">{x.say}</span>
                  {x.done ? (
                    <span className="stamp ink md-done">Done</span>
                  ) : x.href ? (
                    <Link href={x.href} className="btn small">
                      {x.go}
                    </Link>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {waiting.length ? (
        <section className="md-slips" aria-labelledby="wait-h">
          <div className="md-sec-head">
            <h2 id="wait-h">Waiting for your signature</h2>
            <span className="stamp seal">{waiting.length} to sign</span>
          </div>
          <ul>
            {waiting.map((w) => (
              <li key={w.id}>
                <Link href={`/r/${w.id}`} className="slip">
                  <Seal hex={w.id} size={44} />
                  <span>
                    <strong>{ASK[w.type] ?? w.type}</strong>
                    <span className="small muted">{w.name ?? "A venture being formed"}</span>
                  </span>
                  <span className="slip-go">
                    Review and sign <span aria-hidden="true">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="vent-h">
        <div className="md-sec-head">
          <h2 id="vent-h">Your ventures</h2>
          {ventures.length ? (
            <span className="small muted">
              {ventures.length} register{ventures.length === 1 ? "" : "s"} you sign in
            </span>
          ) : null}
        </div>
        {ventures.length ? (
          <ul className="plain v-grid">
            {ventures.map((x) => (
              <li key={x.id}>
                <Link href={`/v/${x.slug}`} className="v-card">
                  <span className="cert-edge t" aria-hidden="true" />
                  <span className="cert-edge b" aria-hidden="true" />
                  <span className="v-card-top">
                    <span>Certificate of ownership</span>
                    <span className="mono">No. {x.id.slice(0, 8)}</span>
                  </span>
                  <Seal hex={x.id} size={110} label={x.name.toUpperCase()} />
                  <strong>{x.name}</strong>
                  {x.tagline ? <span className="v-card-tag">{x.tagline}</span> : null}
                  <span className="v-card-go">
                    Open the register <span aria-hidden="true">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="md-ghost">
            <div className="md-ghost-cert" aria-hidden="true">
              <span className="v-card-top">
                <span>Certificate of ownership</span>
                <span className="mono">No. ________</span>
              </span>
              <Seal hex="your-first-venture" size={96} label="YOURS" className="dim" />
              <span className="md-ghost-line" />
              <span className="md-ghost-line short" />
            </div>
            <div>
              <h3>Your first certificate goes here</h3>
              <p className="muted">
                Once you and your co-founders sign a charter, the venture's register opens and your
                share certificate appears on this desk, checkable by anyone.
              </p>
              <div className="row">
                <StartVenture />
                <Link href="/v/demo-co" className="btn ghost">
                  See the demo venture
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {drafts.length ? (
        <section aria-labelledby="drafts-h">
          <div className="md-sec-head">
            <h2 id="drafts-h">Charters in progress</h2>
          </div>
          <ul className="md-drafts">
            {drafts.map((d) => {
              const [label, at] = stage[d.status] ?? [d.status, 0];
              return (
                <li key={d.id}>
                  <Link href={`/drafts/${d.id}`} className="md-draft">
                    <Seal hex={d.id} size={40} />
                    <span className="md-draft-name">
                      <strong>{d.data.name.trim() || "Untitled venture"}</strong>
                      <span className="small muted">{label}</span>
                    </span>
                    <span className="md-meter" aria-hidden="true">
                      {[1, 2, 3].map((n) => (
                        <i key={n} className={n <= at ? "on" : ""} />
                      ))}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
