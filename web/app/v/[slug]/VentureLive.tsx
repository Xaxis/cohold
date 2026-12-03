"use client";

import {
  BLOCKS_PER_MONTH,
  BLOCKS_PER_YEAR,
  blocksToWords,
  DECISION_NAMES,
  fold,
  nextVestingHeight,
  type RecordBody,
  type SignedRecord,
  stateRootOf,
  type VentureState,
} from "@cohold/protocol";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { CharterText } from "@/components/CharterText";
import { dateOfBlock, fmt, pctOf, short, whenBlock } from "@/components/format";
import { ScrollX } from "@/components/ScrollX";

export interface WireRecord {
  id: string;
  body: RecordBody;
  sigs: [string, number | null][];
}

const TYPE_WORDS: Record<string, string> = {
  formation: "Formed",
  issue: "Shares issued",
  proposal: "Vote opened",
  resolution: "Vote resolved",
  milestone: "Milestone met",
  rekey: "Key changed",
  resign: "Founder resigned",
};

/**
 * Who publishes this venture's records (DECISIONS D16): a signature counts from when it was both
 * anchored and listed by the witness, so nothing kept private can later change this page.
 */
function Witness({ s }: { s: VentureState }) {
  const w = s.witness;
  if (!w)
    return (
      <p style={{ margin: 0 }}>
        <span className="pill warn">no witness</span> A record signed in private could be shown
        later and change this page.
      </p>
    );
  return (
    <p style={{ margin: 0 }}>
      Witness <span className="hash">{short(w.address, 8)}</span>:{" "}
      {w.silent_from !== null ? (
        <>
          <span className="pill warn">silent</span> since block {fmt(w.silent_from)}, so signatures
          now count from their anchors alone.
        </>
      ) : w.last === null ? (
        "no checkpoint yet."
      ) : (
        <>
          {fmt(w.checkpoints)} checkpoint{w.checkpoints === 1 ? "" : "s"}, the last at block{" "}
          {fmt(w.last)}.
        </>
      )}
      {w.waiting > 0
        ? ` ${fmt(w.waiting)} signature${w.waiting === 1 ? " is" : "s are"} anchored and waiting to be listed.`
        : ""}
      {w.unpublished > 0 ? (
        <>
          {" "}
          <span className="pill danger">unpublished</span> It lists {fmt(w.unpublished)} signature
          {w.unpublished === 1 ? "" : "s"} it has not published; if shown later, they would count
          from that listing.
        </>
      ) : null}
    </p>
  );
}

function Clocks({ s, at }: { s: VentureState; at: number }) {
  const items: { h: number; what: string }[] = [];
  for (const l of s.lots) {
    if (!l.vesting || l.now.unvested === 0) continue;
    const facts = { ...l, resolved: new Map(Object.entries(l.resolved)) };
    const next = nextVestingHeight(facts, at);
    if (next === null) continue;
    const cliff = l.vesting.start + l.vesting.cliff_blocks;
    items.push({
      h: next,
      what: next === cliff ? `${l.name}'s cliff: first shares vest` : `${l.name}: next shares vest`,
    });
    const end = l.vesting.start + l.vesting.duration_blocks;
    if (end > next) items.push({ h: end, what: `${l.name}: fully vested` });
  }
  for (const seat of s.seats) {
    if (seat.status !== "seated") continue;
    const open = seat.term_end - s.charter.founders.renewal_window_blocks;
    if (open > at) items.push({ h: open, what: `Renewal vote can open for ${seat.name}` });
    items.push({ h: seat.term_end, what: `${seat.name}'s term ends unless renewed` });
  }
  for (const p of s.proposals)
    if (p.status === "open") items.push({ h: p.closes, what: `Vote closes: ${p.body.title}` });
  const every = s.charter.protections.report_every_blocks;
  if (every > 0 && s.seats.some((x) => x.status === "seated")) {
    const last = Math.max(s.formed, ...s.updates.map((u) => u.body.height));
    items.push({ h: last + every, what: "The founders' next signed update is due" });
  }
  items.sort((a, b) => a.h - b.h);
  if (!items.length) return <p className="muted small">No clocks running.</p>;
  return (
    <ol className="timeline">
      {items.slice(0, 8).map((x, i) => (
        <li key={`${x.what}-${String(x.h)}`} className={i === 0 ? "next" : ""}>
          <div className="clock">
            <span className="what">{x.what}</span>
            <span className="when">
              {whenBlock(x.h, at)} · ~{dateOfBlock(x.h, at)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function VentureLive({
  slug,
  records,
  tip,
  serverRoot,
}: {
  slug: string;
  records: WireRecord[];
  tip: number;
  serverRoot: string;
}) {
  const signed: SignedRecord[] = useMemo(
    () => records.map((r) => ({ id: r.id, body: r.body, signatures: new Map(r.sigs) })),
    [records],
  );
  const formation = records.find((r) => r.body.type === "formation")?.body;
  const formed = formation?.type === "formation" ? formation.height : tip;
  const min = formed;
  const max = Math.max(tip + 4 * BLOCKS_PER_YEAR, formed + 5 * BLOCKS_PER_YEAR);
  const [at, setAt] = useState(tip);
  const nudge = useCallback(
    (d: number) => setAt((h) => Math.min(max, Math.max(min, h + d))),
    [min, max],
  );

  // Single-key shortcuts work only while the slider has focus (WCAG 2.2, SC 2.1.4), so they never
  // fire while someone types or uses a screen reader's own keys elsewhere on the page.
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const steps: Record<string, number> = {
      "[": -BLOCKS_PER_MONTH,
      "]": BLOCKS_PER_MONTH,
      "{": -BLOCKS_PER_YEAR,
      "}": BLOCKS_PER_YEAR,
    };
    const step = steps[e.key];
    if (step !== undefined) nudge(step);
    else if (e.key === "n") setAt(tip);
    else return;
    e.preventDefault();
  };

  const { s, error } = useMemo(() => {
    try {
      return { s: fold(signed, { at, provisional: at >= tip }), error: null };
    } catch (e) {
      return { s: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [signed, at, tip]);
  const rootNow = useMemo(() => {
    try {
      return stateRootOf(fold(signed, { at: tip, provisional: true }));
    } catch {
      return "";
    }
  }, [signed, tip]);

  if (!s) return <p className="note danger">This register doesn&apos;t fold: {error}</p>;
  const future = at > tip;
  const past = at < tip;
  const pending = s.entries.filter((e) => e.provisional || e.status === "pending").length;
  return (
    <div className="stack">
      <section className="travel" aria-label="Time travel">
        <div className="wrap row">
          <label htmlFor="at" className="small" style={{ margin: 0, whiteSpace: "nowrap" }}>
            As of
          </label>
          <input
            id="at"
            type="range"
            min={min}
            max={max}
            step={144}
            value={at}
            onChange={(e) => setAt(Number(e.target.value))}
            onKeyDown={onKey}
            aria-keyshortcuts="[ ] { } n"
            aria-describedby="at-keys"
            aria-valuetext={`block ${fmt(at)}, about ${dateOfBlock(at, tip)}`}
          />
          <output htmlFor="at" aria-live="polite">
            block {fmt(at)} · {dateOfBlock(at, tip)}
          </output>
          <button
            type="button"
            className="btn small"
            onClick={() => setAt(tip)}
            disabled={at === tip}
          >
            Now
          </button>
          <span id="at-keys" className="sr-only">
            Arrow keys move a day. Square brackets move a month, curly braces a year, n returns to
            now.
          </span>
        </div>
      </section>
      <div className="wrap stack">
        {future ? (
          <p className="note seal small">
            A projection {blocksToWords(at - tip)} ahead, if nothing else is signed: vesting runs
            on, terms lapse, votes close. Choose Now, or press <kbd>n</kbd> on the slider, to come
            back.
          </p>
        ) : past ? (
          <p className="note small">
            The register as Bitcoin had confirmed it at block {fmt(at)}. <kbd>[</kbd> <kbd>]</kbd>{" "}
            move a month, <kbd>{"{"}</kbd> <kbd>{"}"}</kbd> a year.
          </p>
        ) : pending ? (
          <p className="note warn small">
            {pending} entr{pending === 1 ? "y is" : "ies are"} signed but still waiting for a
            Bitcoin anchor{s.witness ? " or for the witness to list them" : ""}. They show here
            provisionally.
          </p>
        ) : null}

        <div className="grid side">
          <div className="stack">
            <section className="card">
              <div className="spread">
                <h2>Who owns it</h2>
                <span className="small muted num">
                  {fmt(s.totals.outstanding)} shares · {fmt(s.totals.votes)} votes
                </span>
              </div>
              <ScrollX label="Owners table">
                <table>
                  <thead>
                    <tr>
                      <th>Owner</th>
                      <th className="r">Shares</th>
                      <th style={{ width: "34%" }}>Vested</th>
                      <th className="r">Votes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.holders.map((h) => (
                      <tr key={h.address}>
                        <td>
                          {h.names[0]}
                          {s.seats.some((x) => x.address === h.address && x.status === "seated") ? (
                            <span className="pill" style={{ marginLeft: 6 }}>
                              founder
                            </span>
                          ) : null}
                          <div className="hash">{short(h.address, 8)}</div>
                        </td>
                        <td className="r num">{fmt(h.outstanding)}</td>
                        <td>
                          <div
                            className="bar"
                            title={`${fmt(h.vested)} vested of ${fmt(h.outstanding)}`}
                          >
                            <span
                              className="vested"
                              style={{ width: pctOf(h.vested, h.outstanding) }}
                            />
                            <span className="unvested" style={{ flex: 1 }} />
                          </div>
                          <span className="small muted num">
                            {fmt(h.vested)} vested ({pctOf(h.vested, h.outstanding, 0)})
                          </span>
                        </td>
                        <td className="r num">{pctOf(h.votes_bp, 10_000, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollX>
              {s.lots.some((l) => l.now.cancelled > 0 || l.now.forfeited > 0) ? (
                <p className="small muted" style={{ marginTop: 10 }}>
                  {fmt(s.lots.reduce((n, l) => n + l.now.cancelled + l.now.forfeited, 0))} shares
                  were cancelled or forfeited under the charter.
                </p>
              ) : null}
            </section>

            <section className="card">
              <div className="spread">
                <h2>Votes</h2>
                <Link className="btn small" href={`/v/${slug}/propose`}>
                  Propose a vote
                </Link>
              </div>
              {s.proposals.length ? (
                <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {[...s.proposals].reverse().map((p) => {
                    const t = p.tally;
                    const cast = t.yes + t.no + t.abstain;
                    return (
                      <li key={p.id}>
                        <div className="spread">
                          <Link href={`/v/${slug}/p/${p.id}`}>
                            <strong>{p.body.title}</strong>
                          </Link>
                          <span
                            className={`pill ${p.status === "resolved" ? (p.passed ? "ok" : "danger") : p.status === "open" ? "seal" : "warn"}`}
                          >
                            {p.status === "resolved"
                              ? p.passed
                                ? "passed"
                                : "failed"
                              : p.status === "open"
                                ? "open"
                                : "closed, unrecorded"}
                          </span>
                        </div>
                        <div className="bar" style={{ margin: "6px 0" }} aria-hidden="true">
                          <span className="yes" style={{ width: pctOf(t.yes, t.total) }} />
                          <span className="no" style={{ width: pctOf(t.no, t.total) }} />
                          <span className="abstain" style={{ width: pctOf(t.abstain, t.total) }} />
                        </div>
                        <p className="small muted" style={{ margin: 0 }}>
                          {DECISION_NAMES[p.body.decision]} · yes {pctOf(t.yes, cast || 1)} of votes
                          cast · turnout {pctOf(cast, t.total)} ·{" "}
                          {p.status === "open"
                            ? `closes ${whenBlock(p.closes, at)}`
                            : `closed at ${fmt(p.closes)}`}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  No votes yet. Any owner or founder can open one.
                </p>
              )}
            </section>

            <section className="card">
              <div className="spread">
                <h2>The charter</h2>
                <span className="small muted">
                  version {s.charter.version}
                  {s.charters.length > 1 ? ` · amended ${String(s.charters.length - 1)}×` : ""}
                </span>
              </div>
              <CharterText charter={s.charter} />
            </section>
          </div>

          <aside className="stack">
            <section className="card">
              <h2>Clocks</h2>
              <Clocks s={s} at={at} />
            </section>
            <section className="card">
              <div className="spread">
                <h2>Updates</h2>
                <Link className="btn small" href={`/v/${slug}/act`}>
                  Post or act
                </Link>
              </div>
              {s.updates.length ? (
                <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {[...s.updates]
                    .sort((x, y) => y.body.height - x.body.height)
                    .slice(0, 5)
                    .map((u) => (
                      <li key={u.id}>
                        <Link href={`/r/${u.id}`}>
                          <strong>{u.body.title}</strong>
                        </Link>
                        <p className="small" style={{ margin: "4px 0", whiteSpace: "pre-line" }}>
                          {u.body.text.length > 280 ? `${u.body.text.slice(0, 280)}…` : u.body.text}
                        </p>
                        <p className="small muted" style={{ margin: 0 }}>
                          Signed by{" "}
                          {s.seats.find((x) => x.address === u.author)?.name ?? short(u.author)} at
                          block {fmt(u.body.height)}
                          {u.anchored === null ? " · waiting for its anchor" : ""}
                        </p>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  No signed updates yet.
                </p>
              )}
            </section>
            <section className="card">
              <h2>Founders</h2>
              <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {s.seats.map((seat) => (
                  <li key={seat.address}>
                    <div className="spread">
                      <strong>{seat.name}</strong>
                      <span className={`pill ${seat.status === "seated" ? "ok" : "warn"}`}>
                        {seat.status}
                      </span>
                    </div>
                    <p className="small muted" style={{ margin: 0 }}>
                      {seat.role} ·{" "}
                      {seat.status === "seated"
                        ? `term ends ${whenBlock(seat.term_end, at)}`
                        : `since block ${fmt(seat.ended_at ?? 0)}`}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2>Register</h2>
              <ol className="timeline">
                {s.entries
                  .filter((e) => e.status !== "orphaned")
                  .map((e) => (
                    <li key={e.id} className={e.status === "applied" ? "done" : ""}>
                      <div className="clock">
                        <span className="what">
                          {TYPE_WORDS[e.type] ?? e.type}{" "}
                          {e.status !== "applied" ? (
                            <span className="pill warn">{e.status}</span>
                          ) : e.provisional ? (
                            <span className="pill">anchoring</span>
                          ) : null}
                        </span>
                        <span className="when">
                          {e.effective ? `block ${fmt(e.effective)}` : e.reason}
                          {" · "}
                          <Link href={`/r/${e.id}`}>{e.id.slice(0, 10)}</Link>
                        </span>
                      </div>
                    </li>
                  ))}
              </ol>
            </section>
            <section className="card stack small">
              <h2>Check it yourself</h2>
              <p style={{ margin: 0 }}>
                Your browser just rebuilt this page from the signed records. State root:
              </p>
              <p className="hash" style={{ margin: 0 }}>
                {rootNow}
              </p>
              <p style={{ margin: 0 }}>
                {rootNow === serverRoot ? (
                  <span className="pill ok">matches Cohold&apos;s</span>
                ) : (
                  <span className="pill danger">differs from Cohold&apos;s</span>
                )}
              </p>
              <Witness s={s} />
              <p style={{ margin: 0 }}>
                <Link href={`/verify?v=${slug}`}>Verify every signature and anchor</Link> ·{" "}
                <a href={`/v/${slug}/bundle.json`}>Download the records</a>
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
