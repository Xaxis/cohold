"use client";

import {
  type BundleReport,
  checkedHeaderSource,
  fold,
  otsAnchorCheck,
  stateRootOf,
  type VentureState,
  verifyBundle,
} from "@cohold/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmt, pctOf, short } from "@/components/format";
import { ScrollX } from "@/components/ScrollX";
import { Seal } from "@/components/Seal";

type Step = { label: string; state: "wait" | "run" | "ok" | "fail"; detail?: string };

async function tipFromMempool(): Promise<number> {
  const r = await fetch("https://mempool.space/api/blocks/tip/height");
  if (!r.ok) throw new Error("mempool.space did not answer");
  return Number(await r.text());
}

export function Verifier({ initial }: { initial: string }) {
  const [source, setSource] = useState(initial);
  const [steps, setSteps] = useState<Step[]>([]);
  const [report, setReport] = useState<BundleReport | null>(null);
  const [state, setState] = useState<{
    confirmed: VentureState;
    now: VentureState;
    tip: number;
    root: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Numbers each check: only the latest may change the page, so an earlier one that finishes later
  // can't put its venture's results under another's (development runs effects twice, and a person
  // can start a second check before the first is done).
  const latest = useRef(0);

  const run = useCallback(async (bundle: unknown, me: number) => {
    const live = () => latest.current === me;
    if (!live()) return;
    setError(null);
    setReport(null);
    setState(null);
    const s: Step[] = [
      { label: "Read the records", state: "run" },
      { label: "Check every signature (BIP-322 over OC Stamps)", state: "wait" },
      { label: "Check every anchor against Bitcoin block headers", state: "wait" },
      { label: "Rebuild the cap table, seats and votes", state: "wait" },
    ];
    const show = () => {
      if (live()) setSteps(s.map((x) => ({ ...x })));
    };
    show();
    try {
      const b = bundle as { records?: unknown[]; anchors?: Record<string, unknown> };
      s[0] = {
        ...s[0],
        state: "ok",
        detail: `${String(b.records?.length ?? 0)} records, ${String(Object.keys(b.anchors ?? {}).length)} anchor proofs`,
      } as Step;
      s[1] = { ...s[1], state: "run" } as Step;
      s[2] = { ...s[2], state: "run" } as Step;
      show();
      const rep = await verifyBundle(bundle, otsAnchorCheck(checkedHeaderSource()));
      if (!live()) return;
      const sigs = Object.values(rep.signatures).flat();
      const anchored = sigs.filter((x) => x.anchor !== null).length;
      s[1] = {
        ...s[1],
        state: rep.problems.length ? "fail" : "ok",
        detail: rep.problems.length
          ? `${String(rep.problems.length)} problem(s)`
          : `${String(sigs.length)} signatures verify`,
      } as Step;
      s[2] = {
        ...s[2],
        state: "ok",
        detail: `${String(anchored)} of ${String(sigs.length)} anchored in Bitcoin so far`,
      } as Step;
      s[3] = { ...s[3], state: "run" } as Step;
      show();
      setReport(rep);
      const tip = await tipFromMempool();
      if (!live()) return;
      const confirmed = fold(rep.records, { at: tip, provisional: false });
      const now = fold(rep.records, { at: tip, provisional: true });
      s[3] = { ...s[3], state: "ok", detail: `as of block ${fmt(tip)}` } as Step;
      show();
      setState({ confirmed, now, tip, root: stateRootOf(now) });
    } catch (e) {
      if (!live()) return;
      const i = s.findIndex((x) => x.state === "run");
      if (i >= 0)
        s[i] = {
          ...(s[i] as Step),
          state: "fail",
          detail: e instanceof Error ? e.message : String(e),
        };
      show();
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const fetchAndRun = useCallback(
    async (src: string) => {
      const slug = src
        .trim()
        .replace(/^https?:\/\/[^/]+\/v\//, "")
        .replace(/\/.*$/, "");
      if (!slug) return;
      const me = ++latest.current;
      try {
        const r = await fetch(`/v/${encodeURIComponent(slug)}/bundle.json`);
        if (!r.ok) throw new Error(`no venture "${slug}" here`);
        await run(await r.json(), me);
      } catch (e) {
        if (latest.current === me) setError(e instanceof Error ? e.message : String(e));
      }
    },
    [run],
  );

  useEffect(() => {
    if (initial) void fetchAndRun(initial);
  }, [initial, fetchAndRun]);

  const s = state?.confirmed;
  const mark = { ok: "✓", fail: "✕", run: "", wait: "·" } as const;
  return (
    <div className="grid side-l">
      <div className="stack">
        <section className="card stack" aria-label="What to verify">
          <form
            className="row"
            style={{ flexWrap: "nowrap" }}
            onSubmit={(e) => {
              e.preventDefault();
              void fetchAndRun(source);
            }}
          >
            <input
              aria-label="Venture"
              placeholder="A venture's address, e.g. demo-co"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
            <button className="btn primary" type="submit">
              Verify
            </button>
          </form>
          <div className="small">
            <label htmlFor="bundle-file" className="small muted" style={{ fontWeight: 500 }}>
              Or check a bundle file you downloaded
            </label>
            <input
              id="bundle-file"
              type="file"
              accept="application/json,.json"
              aria-label="Bundle file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const me = ++latest.current;
                try {
                  await run(JSON.parse(await f.text()), me);
                } catch {
                  if (latest.current === me) setError("That file isn't JSON.");
                }
              }}
            />
          </div>
        </section>
        {steps.length ? (
          <section className="card" aria-label="Checks">
            <ol className="checks">
              {steps.map((x) => (
                <li key={x.label} className={x.state}>
                  <span className="mark" aria-hidden="true">
                    {mark[x.state]}
                  </span>
                  <div className="clock">
                    <span className="what">
                      {x.label}{" "}
                      <span className={`state ${x.state}`}>
                        {x.state === "ok"
                          ? "ok"
                          : x.state === "fail"
                            ? "failed"
                            : x.state === "run"
                              ? "checking…"
                              : ""}
                      </span>
                    </span>
                    {x.detail ? <span className="when">{x.detail}</span> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {error ? (
          <p role="alert" className="note danger">
            {error}
          </p>
        ) : null}
      </div>
      <div className="stack">
        {report?.problems.length ? (
          <section className="card stack">
            <h2>Problems</h2>
            {report.problems.map((p, i) => (
              <p
                key={`${String(i)}-${p.reason}`}
                className="note danger small"
                style={{ margin: 0 }}
              >
                {p.record ? <span className="hash">{short(p.record, 8)}: </span> : null}
                {p.reason}
              </p>
            ))}
          </section>
        ) : null}
        {s && state ? (
          <>
            <section className="sheet stack">
              <div className="spread">
                <h2 style={{ margin: 0 }}>{s.name}: confirmed by Bitcoin</h2>
                <span className="pill ok">block {fmt(state.tip)}</span>
              </div>
              <ScrollX label="Owners confirmed by Bitcoin">
                <table>
                  <thead>
                    <tr>
                      <th>Owner</th>
                      <th className="r">Shares</th>
                      <th className="r">Vested</th>
                      <th className="r">Votes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.holders.map((h) => (
                      <tr key={h.address}>
                        <td>
                          <strong>{h.names[0]}</strong> <div className="hash">{h.address}</div>
                        </td>
                        <td className="r figure" style={{ fontSize: "1.25rem" }}>
                          {fmt(h.outstanding)}
                        </td>
                        <td className="r num">{fmt(h.vested)}</td>
                        <td className="r num">{pctOf(h.votes_bp, 10_000, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollX>
              {s.holders.length === 0 ? (
                <p className="small muted">
                  Nothing is anchored yet: Bitcoin hasn&apos;t confirmed the formation.
                </p>
              ) : null}
              <h3>Votes</h3>
              {s.proposals.length ? (
                <div className="small" style={{ display: "grid", gap: 6 }}>
                  {s.proposals.map((p) => (
                    <p key={p.id} style={{ margin: 0 }}>
                      <strong>{p.body.title}</strong>:{" "}
                      {p.status === "resolved" ? (p.passed ? "passed" : "failed") : p.status}, yes{" "}
                      {fmt(p.tally.yes)} / no {fmt(p.tally.no)} / abstain {fmt(p.tally.abstain)} of{" "}
                      {fmt(p.tally.total)}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="small muted" style={{ margin: 0 }}>
                  No confirmed votes.
                </p>
              )}
              <h3>Witness</h3>
              <p className="small" style={{ margin: 0 }}>
                {s.witness ? (
                  <>
                    <span className="hash">{short(s.witness.address, 8)}</span> lists each signature
                    it publishes; a signature counts from the later of its anchor and that listing.{" "}
                    {fmt(s.witness.checkpoints)} confirmed checkpoint
                    {s.witness.checkpoints === 1 ? "" : "s"}
                    {s.witness.last === null ? "" : `, the last at block ${fmt(s.witness.last)}`}
                    {s.witness.silent_from === null
                      ? "."
                      : `; silent since block ${fmt(s.witness.silent_from)}, so signatures it never listed count from their anchors alone.`}
                    {s.witness.unpublished > 0
                      ? ` Warning: it lists ${fmt(s.witness.unpublished)} signature(s) these records do not include, which would count from that listing if shown later.`
                      : ""}
                  </>
                ) : (
                  "None: a record signed and anchored in private could be shown later and change this state."
                )}
              </p>
              {s.issues.length ? (
                <>
                  <h3>Entries the rules refused</h3>
                  <div className="small" style={{ display: "grid", gap: 4 }}>
                    {s.issues.map((x) => (
                      <p key={x.record + x.reason} style={{ margin: 0 }}>
                        {x.type} {short(x.record, 6)}: {x.reason}
                      </p>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
            <section className="card">
              <div className="cert-head" style={{ marginBottom: 0 }}>
                <Seal hex={state.root} size={120} label="STATE" />
                <div className="stack" style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0 }}>State root</h2>
                  <p className="small" style={{ margin: 0 }}>
                    Counting signatures still waiting for their anchor, the state hashes to:
                  </p>
                  <p className="hash" style={{ margin: 0 }}>
                    {state.root}
                  </p>
                  <p className="small" style={{ margin: 0 }}>
                    Compare it, or its seal, with the venture&apos;s page, or with what{" "}
                    <code>node verify/cli.ts</code> prints on your own machine. Equal roots mean the
                    same owners, seats, votes and charter.
                  </p>
                </div>
              </div>
            </section>
          </>
        ) : (
          <section className="sheet" style={{ textAlign: "center" }}>
            <Seal hex={source || "verify"} size={180} label="VERIFY" className="dim" />
            <p className="muted" style={{ margin: "18px auto 0", maxWidth: "28em" }}>
              Name a venture or drop in its bundle. The owners, votes and state root that your own
              browser rebuilds appear here, with the seal they hash to.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
