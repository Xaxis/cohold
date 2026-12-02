import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmt, pctOf, short, whenBlock } from "@/components/format";
import { RecordSummary } from "@/components/RecordSummary";
import { ScrollX } from "@/components/ScrollX";
import { passingWords, resolutionFor } from "@/lib/resolve";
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
  return (
    <div className="wrap">
      <p className="kicker">
        <Link href={`/v/${v.slug}`}>{v.name}</Link> · Vote
      </p>
      <div className="grid side">
        <div className="stack">
          <h1>{p.body.title}</h1>
          <section className="card">
            <RecordSummary body={p.body} s={s} tip={view.tip} />
          </section>
          <section className="card stack">
            <div className="spread">
              <h2 style={{ margin: 0 }}>The count</h2>
              <span
                className={`pill ${p.status === "resolved" ? (p.passed ? "ok" : "danger") : t.passed ? "ok" : "seal"}`}
              >
                {p.status === "resolved"
                  ? p.passed
                    ? "Passed"
                    : "Did not pass"
                  : t.passed
                    ? "Passing now"
                    : "Not passing yet"}
              </span>
            </div>
            <div className="bar" aria-hidden="true">
              <span className="yes" style={{ width: pctOf(t.yes, t.total) }} />
              <span className="no" style={{ width: pctOf(t.no, t.total) }} />
              <span className="abstain" style={{ width: pctOf(t.abstain, t.total) }} />
            </div>
            <p className="small num" style={{ margin: 0 }}>
              Yes {fmt(t.yes)} · No {fmt(t.no)} · Abstain {fmt(t.abstain)} · Not cast{" "}
              {fmt(t.total - cast)} of {fmt(t.total)} votes
            </p>
            <p className="small" style={{ margin: 0 }}>
              {passingWords(p)}
            </p>
            <p className="small muted" style={{ margin: 0 }}>
              Votes are weighted by shares held just before this vote opened, at block{" "}
              {fmt(p.opened)}. Voting {open ? "closes" : "closed"} {whenBlock(p.closes, view.tip)}.
            </p>
          </section>
          <section className="card">
            <h2>Ballots</h2>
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
                        <td>{nameOf(b.voter)}</td>
                        <td>{b.choice}</td>
                        <td className="r num">{fmt(b.weight)}</td>
                        <td className="small">
                          {b.counted ? (
                            <span className="pill ok">counts</span>
                          ) : (
                            <span className="pill warn">{b.note ?? "not counted"}</span>
                          )}{" "}
                          <Link href={`/r/${b.id}`}>{b.id.slice(0, 8)}</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollX>
            ) : (
              <p className="muted small">No ballots yet.</p>
            )}
          </section>
        </div>
        <aside className="stack">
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
