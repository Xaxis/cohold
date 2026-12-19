import {
  canSign,
  type Issuance,
  lint,
  lintGrants,
  missing,
  needsFor,
  type VentureState,
} from "@cohold/protocol";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CharterText } from "@/components/CharterText";
import { short } from "@/components/format";
import { RecordSummary } from "@/components/RecordSummary";
import { Seal } from "@/components/Seal";
import { getViewer } from "@/server/auth/viewer";
import { tipHeight } from "@/server/chain";
import { pg } from "@/server/db";
import { getRecord, ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { type MyKey, SignPanel } from "./SignPanel";

export const metadata: Metadata = { title: "Review and sign" };

const TITLES: Record<string, string> = {
  formation: "Form the venture",
  issue: "Issue shares",
  proposal: "Open a vote",
  resolution: "Record a vote's result",
  ballot: "Cast a vote",
  milestone: "Confirm a milestone",
  rekey: "Move to a new key",
  resign: "Resign a founder seat",
  update: "Post an update",
  checkpoint: "A witness checkpoint",
};

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{64}$/.test(id)) notFound();
  const r = await getRecord(id);
  if (!r) notFound();
  const viewer = await getViewer();
  const tip = await tipHeight();
  let state: VentureState | null = null;
  if (r.body.type !== "formation") state = (await ventureView(r.venture))?.now ?? null;
  const venture = await findVenture(r.venture);
  const needs = (() => {
    try {
      return needsFor(state, r.body);
    } catch {
      return null;
    }
  })();
  const signed = new Set(r.stamps.map((s) => s.address));
  const left = needs ? missing(needs, signed) : null;
  let mine: MyKey[] = [];
  /** The viewer's keys that have already signed this. */
  let done: string[] = [];
  if (viewer && needs && !r.published_at) {
    const keys = await pg()<
      MyKey[]
    >`select address, kind, credential_id from cohold.keys where person_id = ${viewer.personId}`;
    mine = keys.filter((k) => canSign(needs, signed, k.address));
    done = keys.filter((k) => signed.has(k.address)).map((k) => k.address);
  }
  // A formation's charter, or the new charter an amendment proposes: both are linted, and danger
  // findings must be acknowledged before signing either.
  const b = r.body;
  const amendment = b.type === "proposal" && b.action?.type === "amend" ? b.action.charter : null;
  const charter = b.type === "formation" ? b.charter : amendment;
  const grants: Issuance[] =
    b.type === "formation" || b.type === "issue"
      ? b.issuances
      : b.type === "proposal" && b.action?.type === "issue"
        ? b.action.issuances
        : [];
  const findings = [
    ...(charter ? lint(charter) : []),
    ...("height" in b ? lintGrants(grants, b.height) : []),
  ];
  const danger = findings.filter((f) => f.level === "danger").length;
  const grantFindings = findings.filter((f) => f.code === "vesting_backdated");
  const names = new Map<string, string>();
  if (r.body.type === "formation") for (const f of r.body.founders) names.set(f.address, f.name);
  for (const h of state?.holders ?? []) names.set(h.address, h.names[0] ?? "");
  const label = (a: string) => names.get(a) || short(a, 8);

  return (
    <div className="wrap">
      <p className="kicker">
        {venture ? (
          <Link href={`/v/${venture.slug}`}>{venture.name}</Link>
        ) : r.body.type === "formation" ? (
          r.body.name
        ) : (
          "Record"
        )}{" "}
        · {r.body.type}
      </p>
      <div className="grid side">
        <article className="sheet stack">
          <header className="cert-head">
            <Seal hex={r.id} size={132} label={r.body.type.toUpperCase()} />
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: "clamp(2rem, 4vw, 3.2rem)" }}>{TITLES[r.body.type]}</h1>
              <p className="small muted" style={{ margin: 0 }}>
                Record <span className="hash">{r.id}</span>
              </p>
            </div>
          </header>
          <RecordSummary body={r.body} s={state} tip={tip} />
          {grantFindings.map((f) => (
            <p key={f.path} className="note small warn" style={{ margin: "16px 0 0" }}>
              {f.text}
            </p>
          ))}
          {b.type === "formation" ? (
            <section aria-labelledby="signing-charter" style={{ marginTop: 32 }}>
              <h2 id="signing-charter" className="label" style={{ marginBottom: 18 }}>
                The charter you are signing
              </h2>
              <CharterText charter={b.charter} findings={findings} />
            </section>
          ) : null}
        </article>
        <aside className="stack" style={{ position: "sticky", top: 84 }}>
          <section className="card">
            <div className="spread" style={{ marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: "1.4rem" }}>Signatures</h2>
              <span className={`pill ${r.published_at ? "ok" : "seal"}`}>
                {r.published_at ? "Complete" : "Collecting"}
              </span>
            </div>
            <ul className="plain">
              {r.stamps.map((s) => (
                <li key={s.digest} className="sigline">
                  <span className="name">{label(s.address)}</span>
                  <span className={`pill ${s.anchor ? "ok" : ""}`}>
                    {s.anchor ? `anchored · ${String(s.anchor)}` : "signed · anchoring"}
                  </span>
                </li>
              ))}
              {left?.addresses.map((a) => (
                <li key={a} className="sigline">
                  <span className="name muted">{label(a)}</span>
                  <span className="pill warn">not yet</span>
                </li>
              ))}
              {left?.groups.map((g) => (
                <li key={g.label} className="sigline">
                  <span className="name muted">
                    {g.k > 1 ? `${String(g.k)} of ` : ""}
                    {g.label}
                  </span>
                  <span className="pill warn">not yet</span>
                </li>
              ))}
            </ul>
          </section>
          {r.published_at ? (
            venture ? (
              <p className="note ok small">
                Every signature is in.{" "}
                <Link href={`/v/${venture.slug}`}>See it on the venture&apos;s page</Link>.
              </p>
            ) : null
          ) : viewer ? (
            <SignPanel
              recordId={r.id}
              body={r.body}
              bytes={r.text}
              keys={mine}
              signed={done}
              danger={danger}
            />
          ) : (
            <p className="card small">
              <Link href={`/signin?next=/r/${r.id}`}>Sign in</Link> to sign this.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
