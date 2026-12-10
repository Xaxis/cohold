import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmt, pctOf, short, whenBlock } from "@/components/format";
import { RecordSummary } from "@/components/RecordSummary";
import { RuleGlyph, TallyGlyph } from "@/components/RuleGlyph";
import { ScrollX } from "@/components/ScrollX";
import { Seal } from "@/components/Seal";
import { passingWords, resolutionFor } from "@/lib/resolve";
import { ruleCounts } from "@/lib/votes";
import { getViewer } from "@/server/auth/viewer";
import { ballotProblem, trialBallot, ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { Vote } from "./Vote";

export const metadata: Metadata = { title: "Vote" };

export default async function ProposalPage({
  params,
}: {
  params: Promise<{ slug: string; pid: string }>;
}) {
  const { slug, pid } = await params;
  const v = await findVenture(slug);
  if (!v) notFound();
  const view = await ventureView(v.id);
  const p = view?.now.proposals.find((x) => x.id === pid);
  if (!view || !p) notFound();
  const viewer = await getViewer();
  const s = view.now;
  const t = p.tally;
  const cast = t.yes + t.no + t.abstain;
  const nameOf = (a: string) =>
    s.holders.find((h) => h.address === a)?.names[0] ??
    s.seats.find((x) => x.address === a)?.name ??
    short(a, 6);
  // The keys the viewer can vote with, as the fold decides: holders at the snapshot, founders
  // whose consent the rule needs, and keys that holdings moved to after the snapshot.
  const voters = (viewer?.addresses ?? []).flatMap((a) => {
    if (ballotProblem(view, v.id, p.id, a)) return [];
    const weight = trialBallot(view, v.id, p.id, a)?.weight ?? 0;
    return [{ address: a, name: nameOf(a), weight: `${fmt(weight)} votes` }];
  });
  // The count after the close comes from what Bitcoin has confirmed; before it, consent may carry it.
  const confirmedP = view.confirmed.proposals.find((x) => x.id === pid);
  const res =
    view.tip > p.closes
      ? confirmedP
        ? resolutionFor(view.confirmed, confirmedP, view.tip)
        : null
      : resolutionFor(s, p, view.tip);
  // The record must extend the register as it stands, anchored or not.
  if (res?.ok) res.body.prev = s.head;
  const open = p.status === "open";
  // A passed vote to issue shares is carried out by the registrar, with the new holder accepting.
  const carryOut =
    p.enacted && p.resolution && p.body.action?.type === "issue" && !p.issued
      ? {
          cohold: 1 as const,
          type: "issue" as const,
          venture: v.id,
          prev: s.head,
          height: view.tip,
          authority: p.resolution,
          issuances: p.body.action.issuances,
        }
      : null;
  const quorum = p.rule.by === "founders" ? 0 : p.rule.quorum_bp;
  const verdict =
    p.status === "resolved"
      ? p.passed
        ? "Passed"
        : "Did not pass"
      : t.passed
        ? "Passing now"
        : "Not passing yet";
  return (
    <div className="wrap">
      <p className="kicker">
        <Link href={`/v/${v.slug}`}>{v.name}</Link> · Vote
      </p>
      <div className="grid side">
        <div className="stack">
          <article className="sheet">
            <header className="cert-head">
              <Seal hex={p.id} size={120} label="PROPOSAL" />
              <div style={{ minWidth: 0 }}>
                <h1 style={{ fontSize: "clamp(1.9rem, 3.6vw, 3rem)" }}>{p.body.title}</h1>
                <p className="small muted" style={{ margin: 0 }}>
                  Record <span className="hash">{p.id}</span>
                </p>
              </div>
            </header>
            <RecordSummary body={p.body} s={s} tip={view.tip} />
          </article>
          <section className="card stack" aria-labelledby="count-h">
            <div className="spread">
              <h2 id="count-h" style={{ margin: 0 }}>
                The count
              </h2>
              <span
                className={`stamp ${p.status === "resolved" ? (p.passed ? "ok" : "danger") : t.passed ? "ok" : "seal"}`}
              >
                {verdict}
              </span>
            </div>
            <dl className="facts">
              <div>
                <dt>Yes</dt>
                <dd>{fmt(t.yes)}</dd>
              </div>
              <div>
                <dt>No</dt>
                <dd>{fmt(t.no)}</dd>
              </div>
              <div>
                <dt>Abstain</dt>
                <dd>{fmt(t.abstain)}</dd>
              </div>
              <div>
                <dt>Not cast</dt>
                <dd>{fmt(t.total - cast)}</dd>
              </div>
            </dl>
            <div className="vote-viz">
              <figure>
                <RuleGlyph rule={p.rule} size={104} />
                <figcaption>
                  <b>The rule</b>
                  {p.rule.by === "founders"
                    ? "every founder agrees"
                    : `at least ${String(ruleCounts(p.rule).cast)} of 100 take part, ${String(ruleCounts(p.rule).yes)} say yes`}
                </figcaption>
              </figure>
              <span className="vs" aria-hidden="true">
                vs
              </span>
              <figure>
                <TallyGlyph t={t} size={104} />
                <figcaption>
                  <b>The count</b>
                  yes {pctOf(t.yes, t.yes + t.no || 1)} of yes and no · turnout{" "}
                  {pctOf(cast, t.total)}
                </figcaption>
              </figure>
            </div>
            <div className="tally" aria-hidden="true" style={{ height: 16, marginTop: 26 }}>
              <span className="yes" style={{ width: pctOf(t.yes, t.total) }} />
              <span className="no" style={{ width: pctOf(t.no, t.total) }} />
              <span className="abstain" style={{ width: pctOf(t.abstain, t.total) }} />
              {quorum > 0 ? (
                <span
                  className={`line${quorum > 8000 ? " end" : ""}`}
                  style={{ left: `${String(quorum / 100)}%` }}
                  data-label={`quorum ${String(quorum / 100)}%`}
                />
              ) : null}
            </div>
            <p style={{ margin: 0 }}>{passingWords(p)}</p>
            <p className="small muted" style={{ margin: 0 }}>
              Votes are weighted by shares held just before this vote opened, at block{" "}
              {fmt(p.opened)}. Voting {open ? "closes" : "closed"} {whenBlock(p.closes, view.tip)}.
            </p>
          </section>
          <section className="card" aria-labelledby="ballots-h">
            <h2 id="ballots-h">Ballots</h2>
            {p.ballots.length ? (
              <ScrollX label="Ballots table">
                <table>
                  <thead>
                    <tr>
                      <th>Voter</th>
                      <th>Choice</th>
                      <th className="r">Weight</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.ballots.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <strong>{nameOf(b.voter)}</strong>
                        </td>
                        <td>
                          <span
                            className={`pill ${b.choice === "yes" ? "ok" : b.choice === "no" ? "danger" : ""}`}
                          >
                            {b.choice}
                          </span>
                        </td>
                        <td className="r figure" style={{ fontSize: "1.2rem" }}>
                          {fmt(b.weight)}
                        </td>
                        <td className="small">
                          {b.counted ? (
                            <span className="muted">counts</span>
                          ) : (
                            <span className="pill warn">{b.note ?? "not counted"}</span>
                          )}{" "}
                          ·{" "}
                          <Link className="hash" href={`/r/${b.id}`}>
                            {b.id.slice(0, 8)}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollX>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                No ballots yet.
              </p>
            )}
          </section>
        </div>
        <aside className="stack" style={{ position: "sticky", top: 84 }}>
          {viewer ? (
            <Vote
              venture={v.id}
              proposal={p.id}
              voters={voters}
              resolution={res?.ok ? res.body : null}
              open={open}
              carryOut={carryOut}
            />
          ) : (
            <p className="card small">
              <Link href={`/signin?next=/v/${v.slug}/p/${p.id}`}>Sign in</Link> to vote.
            </p>
          )}
          {res && !res.ok && p.status !== "resolved" ? (
            <p className="note small">{res.why}</p>
          ) : null}
          {viewer && open && voters.length === 0 ? (
            <p className="note small">None of your keys held votes when this vote opened.</p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
