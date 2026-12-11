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
import { OwnershipRing } from "@/components/OwnershipRing";
import { RuleGlyph, TallyGlyph } from "@/components/RuleGlyph";
import { Ruler, type RulerMark } from "@/components/Ruler";
import { ScrollX } from "@/components/ScrollX";
import { Seal } from "@/components/Seal";
import { SealLock } from "@/components/SealLock";
import { ruleCounts } from "@/lib/votes";
import { EmbedBadge } from "./EmbedBadge";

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

/** One colour per owner, the same in the strip, the table and the legend. */
const tone = (i: number) => `o${String(i % 6)}`;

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

interface Due {
  h: number;
  what: string;
  kind: "clk" | "vote";
}

/** What falls due after block `at`, soonest first: vesting, terms, renewals, votes, updates. */
function clocksOf(s: VentureState, at: number): Due[] {
  const items: Due[] = [];
  for (const l of s.lots) {
    if (!l.vesting || l.now.unvested === 0) continue;
    const facts = { ...l, resolved: new Map(Object.entries(l.resolved)) };
    const next = nextVestingHeight(facts, at);
    if (next === null) continue;
    const cliff = l.vesting.start + l.vesting.cliff_blocks;
    items.push({
      h: next,
      kind: "clk",
      what: next === cliff ? `${l.name}'s cliff: first shares vest` : `${l.name}: next shares vest`,
    });
    const end = l.vesting.start + l.vesting.duration_blocks;
    if (end > next) items.push({ h: end, kind: "clk", what: `${l.name}: fully vested` });
  }
  for (const seat of s.seats) {
    if (seat.status !== "seated") continue;
    const open = seat.term_end - s.charter.founders.renewal_window_blocks;
    if (open > at)
      items.push({ h: open, kind: "vote", what: `Renewal vote can open for ${seat.name}` });
    items.push({ h: seat.term_end, kind: "clk", what: `${seat.name}'s term ends unless renewed` });
  }
  for (const p of s.proposals)
    if (p.status === "open")
      items.push({ h: p.closes, kind: "vote", what: `Vote closes: ${p.body.title}` });
  const every = s.charter.protections.report_every_blocks;
  if (every > 0 && s.seats.some((x) => x.status === "seated")) {
    const last = Math.max(s.formed, ...s.updates.map((u) => u.body.height));
    items.push({ h: last + every, kind: "clk", what: "The founders' next signed update is due" });
  }
  return items.filter((x) => x.h > at).sort((a, b) => a.h - b.h);
}

export function VentureLive({
  slug,
  name,
  origin,
  records,
  tip,
  serverRoot,
  children,
}: {
  slug: string;
  name: string;
  /** The site's own origin, for the badge's embed code. */
  origin: string;
  records: WireRecord[];
  tip: number;
  serverRoot: string;
  /** The last section of the ledger (backing), drawn on the server. */
  children?: React.ReactNode;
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
  // The venture as of the tip: the root this browser checks, and the marks on the ruler, which
  // stay put while the cursor travels.
  const now = useMemo(() => {
    try {
      return fold(signed, { at: tip, provisional: true });
    } catch {
      return null;
    }
  }, [signed, tip]);
  const rootNow = useMemo(() => (now ? stateRootOf(now) : ""), [now]);
  const marks: RulerMark[] = useMemo(() => {
    if (!now) return [];
    const done = now.entries
      .filter((e) => e.status === "applied" && e.effective !== null)
      .map((e): RulerMark => ({ h: e.effective ?? 0, kind: "ev" }));
    const due = clocksOf(now, tip).map((c): RulerMark => ({ h: c.h, kind: c.kind }));
    // Two things due at one block are one mark.
    return [...new Map([...done, ...due].map((m) => [`${m.kind}-${String(m.h)}`, m])).values()];
  }, [now, tip]);

  if (!s) return <p className="note danger">This register doesn&apos;t fold: {error}</p>;
  const future = at > tip;
  const past = at < tip;
  const pending = s.entries.filter((e) => e.provisional || e.status === "pending").length;
  const clocks = clocksOf(s, at);
  const total = s.holders.reduce((n, h) => n + h.outstanding, 0);
  const vestedAll = s.holders.reduce((n, h) => n + h.vested, 0);
  const term = s.charter.founders.term_blocks;
  const renewal = s.charter.founders.renewal_window_blocks;
  const clauses = s.charter.clauses.length;
  const seatedSet = new Set(s.seats.filter((x) => x.status === "seated").map((x) => x.address));
  const match = rootNow === serverRoot;
  return (
    <>
      <section className="travel" aria-label="Time travel">
        <div className="wrap bar-row">
          <label htmlFor="at">As of</label>
          <div className="ruler">
            <Ruler min={min} max={max} tip={tip} marks={marks} />
            <input
              id="at"
              type="range"
              min={min}
              max={max}
              step={144}
              value={at}
              onChange={(e) => setAt(Number(e.target.value))}
              onKeyDown={onKey}
              aria-label="As of"
              aria-keyshortcuts="[ ] { } n"
              aria-describedby="at-keys"
              aria-valuetext={`block ${fmt(at)}, about ${dateOfBlock(at, tip)}`}
            />
          </div>
          <div className="row" style={{ flexWrap: "nowrap", gap: 14 }}>
            <output
              htmlFor="at"
              aria-live="polite"
              className={future ? "ahead" : past ? "behind" : ""}
            >
              <b>block {fmt(at)}</b>{" "}
              <span>
                {future ? "projected · " : past ? "in the past · " : "now · "}
                {dateOfBlock(at, tip)}
              </span>
            </output>
            <button
              type="button"
              className="btn small"
              onClick={() => setAt(tip)}
              disabled={at === tip}
            >
              Now
            </button>
          </div>
          <span id="at-keys" className="sr-only">
            Arrow keys move a day. Square brackets move a month, curly braces a year, n returns to
            now.
          </span>
        </div>
      </section>

      <div className="wrap">
        {future ? (
          <p className="note seal small" style={{ marginTop: 20 }}>
            A projection {blocksToWords(at - tip)} ahead, if nothing else is signed: vesting runs
            on, terms lapse, votes close. Choose Now, or press <kbd>n</kbd> on the ruler, to come
            back.
          </p>
        ) : past ? (
          <p className="note small" style={{ marginTop: 20 }}>
            The register as Bitcoin had confirmed it at block {fmt(at)}. On the ruler, <kbd>[</kbd>{" "}
            <kbd>]</kbd> move a month and <kbd>{"{"}</kbd> <kbd>{"}"}</kbd> a year.
          </p>
        ) : pending ? (
          <p className="note warn small" style={{ marginTop: 20 }}>
            {pending} entr{pending === 1 ? "y is" : "ies are"} signed but still waiting for a
            Bitcoin anchor{s.witness ? " or for the witness to list them" : ""}. They show here
            provisionally.
          </p>
        ) : null}

        <div className="ledger">
          <section aria-labelledby="own-h" id="owners">
            <header>
              <span className="idx">01</span>
              <h2 id="own-h">Who owns it</h2>
              <p className="num">
                {fmt(s.totals.outstanding)} shares and {fmt(s.totals.votes)} votes at block{" "}
                {fmt(at)}. Solid: vested. Pale: still vesting.
              </p>
            </header>
            <div className="own">
              {total > 0 ? (
                <OwnershipRing
                  owners={s.holders.map((h, i) => ({
                    key: h.address,
                    shares: h.outstanding,
                    vested: h.vested,
                    tone: i,
                  }))}
                  size={232}
                >
                  <span className="ring-n num">{fmt(total)}</span>
                  <span className="ring-l">shares</span>
                  <span className="ring-s num">{pctOf(vestedAll, total, 0)} vested</span>
                </OwnershipRing>
              ) : null}
              <div className="own-list">
                <ScrollX label="Owners table">
                  <table className="owners">
                    <thead>
                      <tr>
                        <th>Owner</th>
                        <th className="r">Shares</th>
                        <th style={{ width: "32%" }}>Vested</th>
                        <th className="r">Votes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.holders.map((h, i) => (
                        <tr key={h.address} className={tone(i)}>
                          <td>
                            <span className="who">
                              <span className="sw" aria-hidden="true" />
                              <strong>{h.names[0]}</strong>
                              {seatedSet.has(h.address) ? (
                                <span className="pill">founder</span>
                              ) : null}
                            </span>
                            <span className="hash" style={{ display: "block", marginTop: 2 }}>
                              {short(h.address, 8)}
                            </span>
                          </td>
                          <td className="r figure">{fmt(h.outstanding)}</td>
                          <td>
                            <span
                              className="bar-v"
                              title={`${fmt(h.vested)} vested of ${fmt(h.outstanding)}`}
                            >
                              <i style={{ width: pctOf(h.vested, h.outstanding) }} />
                            </span>
                            <span className="small muted num">
                              {fmt(h.vested)} vested ({pctOf(h.vested, h.outstanding, 0)})
                            </span>
                          </td>
                          <td className="r pct">{pctOf(h.votes_bp, 10_000, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollX>
                {s.holders.length === 0 ? (
                  <p className="muted small">No one holds shares at this block.</p>
                ) : null}
                {s.lots.some((l) => l.now.cancelled > 0 || l.now.forfeited > 0) ? (
                  <p className="small muted" style={{ marginTop: 10 }}>
                    {fmt(s.lots.reduce((n, l) => n + l.now.cancelled + l.now.forfeited, 0))} shares
                    were cancelled or forfeited under the charter.
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section aria-labelledby="clock-h" id="clocks">
            <header>
              <span className="idx">02</span>
              <h2 id="clock-h">On the clock</h2>
              <p>What falls due next, counted in Bitcoin blocks from the cursor.</p>
            </header>
            <div>
              {clocks.length ? (
                <ol className="tape plain">
                  {clocks.slice(0, 6).map((c, i) => (
                    <li
                      key={`${c.what}-${String(c.h)}`}
                      className={`${c.kind}${i === 0 ? " first" : ""}`}
                    >
                      <span className="in">{blocksToWords(c.h - at)}</span>
                      <span className="dot" aria-hidden="true" />
                      <span className="what">
                        {c.what}
                        <span className="block">
                          block {fmt(c.h)} · ~{dateOfBlock(c.h, tip)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  No clocks running.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="votes-h" id="votes">
            <header>
              <span className="idx">03</span>
              <h2 id="votes-h">Votes</h2>
              <p>Weighted by shares. Each is drawn as its rule beside its count.</p>
              <Link className="btn small" href={`/v/${slug}/propose`}>
                Propose a vote
              </Link>
            </header>
            <div>
              {s.proposals.length ? (
                <ul className="plain votes">
                  {[...s.proposals].reverse().map((p) => {
                    const t = p.tally;
                    const cast = t.yes + t.no + t.abstain;
                    const status =
                      p.status === "resolved"
                        ? p.passed
                          ? ["passed", "ok"]
                          : ["failed", "danger"]
                        : p.status === "open"
                          ? ["open", "seal"]
                          : ["closed, unrecorded", "warn"];
                    return (
                      <li key={p.id} className="vote-card">
                        <div className="vote-top">
                          <div>
                            <Link className="title" href={`/v/${slug}/p/${p.id}`}>
                              {p.body.title}
                            </Link>
                            <p className="vote-meta">
                              {DECISION_NAMES[p.body.decision]} ·{" "}
                              {p.status === "open"
                                ? `closes ${whenBlock(p.closes, at)}`
                                : `closed at block ${fmt(p.closes)}`}
                            </p>
                          </div>
                          <span className={`stamp ${status[1]}`}>{status[0]}</span>
                        </div>
                        <div className="vote-viz">
                          <figure>
                            <RuleGlyph rule={p.rule} size={92} />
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
                            <TallyGlyph t={t} size={92} />
                            <figcaption>
                              <b>The count</b>
                              yes {pctOf(t.yes, t.yes + t.no || 1)} of yes and no · turnout{" "}
                              {pctOf(cast, t.total)}
                            </figcaption>
                          </figure>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  No votes yet. Any owner or founder can open one.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="founders-h" id="founders">
            <header>
              <span className="idx">04</span>
              <h2 id="founders-h">Founders</h2>
              <p>
                Seats run for terms of {blocksToWords(term)}; owners renew them or let them lapse.
                Hatched: the window for a renewal vote.
              </p>
            </header>
            <div className="seats">
              {s.seats.map((seat) => {
                const start = seat.term_end - term;
                const used = Math.min(1, Math.max(0, (at - start) / term));
                return (
                  <div key={seat.address} className="seat2">
                    <div className="seat-who">
                      <Seal hex={seat.address} size={48} />
                      <span>
                        <strong>{seat.name}</strong>
                        <span className="small muted">{seat.role}</span>
                      </span>
                      <span className={`stamp ${seat.status === "seated" ? "ok" : "warn"}`}>
                        {seat.status}
                      </span>
                    </div>
                    {seat.status === "seated" ? (
                      <div className="seat-track">
                        <div className="track" aria-hidden="true">
                          <i style={{ width: `${(used * 100).toFixed(1)}%` }} />
                          <b
                            style={{
                              left: `${(((term - renewal) / term) * 100).toFixed(1)}%`,
                            }}
                          />
                        </div>
                        <div className="track-scale small muted">
                          <span>
                            Term {seat.term} from block {fmt(start)}
                          </span>
                          <span>ends {whenBlock(seat.term_end, at)}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="small muted" style={{ margin: 0 }}>
                        Since block {fmt(seat.ended_at ?? 0)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="updates-h" id="updates">
            <header>
              <span className="idx">05</span>
              <h2 id="updates-h">Updates</h2>
              <p>Signed by the founders, so nobody can quietly edit one later.</p>
              <Link className="btn small" href={`/v/${slug}/act`}>
                Post or act
              </Link>
            </header>
            <div>
              {s.updates.length ? (
                <ul className="plain letters">
                  {[...s.updates]
                    .sort((x, y) => y.body.height - x.body.height)
                    .slice(0, 5)
                    .map((u) => (
                      <li key={u.id} className="letter">
                        <Link className="title" href={`/r/${u.id}`}>
                          {u.body.title}
                        </Link>
                        <p style={{ margin: "6px 0", whiteSpace: "pre-line" }}>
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
                <div className="empty">
                  <p className="muted small" style={{ margin: 0 }}>
                    No signed updates yet. The charter asks for one every{" "}
                    {blocksToWords(s.charter.protections.report_every_blocks)}.
                  </p>
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="charter-h" id="charter">
            <header>
              <span className="idx">06</span>
              <h2 id="charter-h">The charter</h2>
              <p>
                Version {s.charter.version}
                {s.charters.length > 1 ? `, amended ${String(s.charters.length - 1)}×` : ""}. Signed
                by every founder; binds everyone.
                {clauses ? ` ${String(clauses)} clause${clauses === 1 ? "" : "s"} of its own.` : ""}
              </p>
            </header>
            <div className="stack">
              <div className="decide">
                <h3 className="label">Who decides what, at a glance</h3>
                <ul className="plain decide-grid">
                  {(Object.keys(DECISION_NAMES) as (keyof typeof DECISION_NAMES)[]).map((k) => {
                    const r = s.charter.decisions[k];
                    const c = ruleCounts(r);
                    return (
                      <li key={k}>
                        <RuleGlyph rule={r} size={54} />
                        <span>
                          <span className="d-name">{DECISION_NAMES[k]}</span>
                          <span className="d-count num">
                            {r.by === "founders"
                              ? "every founder"
                              : `${String(c.cast)} vote · ${String(c.yes)} yes`}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="sheet">
                <CharterText charter={s.charter} />
              </div>
            </div>
          </section>

          <section aria-labelledby="register-h" id="register">
            <header>
              <span className="idx">07</span>
              <h2 id="register-h">Register</h2>
              <p>Every record in order, each pointing at the one before, each with its own seal.</p>
            </header>
            <div>
              <ol className="chain plain">
                {s.entries
                  .filter((e) => e.status !== "orphaned")
                  .map((e) => (
                    <li key={e.id}>
                      <span className="chain-node">
                        <Seal hex={e.id} size={40} />
                      </span>
                      <span className="chain-body">
                        <strong>{TYPE_WORDS[e.type] ?? e.type}</strong>{" "}
                        {e.status !== "applied" ? (
                          <span className="pill warn">{e.status}</span>
                        ) : e.provisional ? (
                          <span className="pill">anchoring</span>
                        ) : null}
                        <span className="block">
                          {e.effective ? `block ${fmt(e.effective)}` : "not yet"}
                        </span>
                        {e.status !== "applied" && e.reason ? (
                          <span className="small muted" style={{ display: "block" }}>
                            {e.reason}
                          </span>
                        ) : null}
                      </span>
                      <Link className="hash" href={`/r/${e.id}`}>
                        {e.id.slice(0, 10)}
                      </Link>
                    </li>
                  ))}
              </ol>
            </div>
          </section>

          <section aria-labelledby="check-h" id="check">
            <header>
              <span className="idx">08</span>
              <h2 id="check-h">Check it yourself</h2>
              <p>
                Your browser just rebuilt {name} from the signed records, with the same code Cohold
                runs.
              </p>
            </header>
            <div className="stack check">
              <SealLock
                a={rootNow || "0"}
                b={serverRoot}
                labelA="Your browser's root"
                labelB="Cohold's root"
                size={150}
                say="Your browser and Cohold agree, line for line."
              />
              <p style={{ margin: 0 }}>State root, counting signatures still on their way:</p>
              <p className="hash" style={{ margin: 0 }}>
                {rootNow}
              </p>
              <p style={{ margin: 0 }}>
                {match ? (
                  <span className="pill ok">matches Cohold&apos;s</span>
                ) : (
                  <span className="pill danger">differs from Cohold&apos;s</span>
                )}
              </p>
              <Witness s={s} />
              <p className="row" style={{ margin: 0 }}>
                <Link className="btn small primary" href={`/verify?v=${slug}`}>
                  Verify every signature and anchor
                </Link>
                <a className="btn small" href={`/v/${slug}/bundle.json`}>
                  Download the records
                </a>
              </p>
              <EmbedBadge slug={slug} name={name} origin={origin} />
            </div>
          </section>

          {children}
        </div>
      </div>
    </>
  );
}
