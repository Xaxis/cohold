/**
 * The landing page's illustrations: each principle and each rule drawn as what it does. All are
 * decoration beside text that says the same thing, so screen readers skip them.
 */
import { BLOCKS_PER_YEAR } from "@cohold/protocol";
import { Seal } from "@/components/Seal";

/** Founders and owners all bound to the one charter. */
export function BindArt() {
  const founders = [
    { x: 70, y: 60, n: "Ada" },
    { x: 70, y: 150, n: "Ben" },
  ];
  const owners = [
    { x: 450, y: 40 },
    { x: 480, y: 105 },
    { x: 450, y: 170 },
    { x: 395, y: 205 },
  ];
  return (
    <svg className="art bind" viewBox="0 0 540 230" aria-hidden="true">
      {founders.map((f) => (
        <line key={f.n} x1={f.x} y1={f.y} x2={230} y2={115} className="ln f" />
      ))}
      {owners.map((o) => (
        <line
          key={`${String(o.x)}-${String(o.y)}`}
          x1={o.x}
          y1={o.y}
          x2={310}
          y2={115}
          className="ln o"
        />
      ))}
      <g transform="translate(222 40)">
        <rect width="96" height="150" rx="4" className="doc" />
        <line x1="16" x2="80" y1="24" y2="24" className="docl" />
        {[40, 52, 64, 76, 88, 100].map((y) => (
          <line key={y} x1="16" x2={y % 24 ? 72 : 80} y1={y} y2={y} className="docl thin" />
        ))}
        <circle cx="64" cy="126" r="11" className="wax" />
      </g>
      {founders.map((f) => (
        <g key={f.n}>
          <circle cx={f.x} cy={f.y} r="17" className="nd f" />
          <text x={f.x} y={f.y + 4} className="nt">
            {f.n}
          </text>
        </g>
      ))}
      {owners.map((o) => (
        <circle key={`${String(o.x)}-${String(o.y)}c`} cx={o.x} cy={o.y} r="11" className="nd o" />
      ))}
      <text x="70" y="205" className="cap">
        founders sign it
      </text>
      <text x="450" y="226" className="cap">
        owners hold it
      </text>
    </svg>
  );
}

/** Records, folded, give one root: the same on any machine. */
export function FoldArt({ ids, root }: { ids: string[]; root: string }) {
  return (
    <div className="art fold" aria-hidden="true">
      <div className="fold-chain">
        {ids.slice(0, 4).map((id) => (
          <span key={id} className="fold-rec">
            <Seal hex={id} size={52} />
            <code>{id.slice(0, 6)}</code>
          </span>
        ))}
      </div>
      <span className="fold-arrow">fold</span>
      <span className="fold-root">
        <Seal hex={root} size={132} label="STATE" />
        <code>{root.slice(0, 10)}…</code>
      </span>
    </div>
  );
}

/** The key stays on the device; only its address leaves. */
export function KeyArt({ address }: { address: string }) {
  return (
    <div className="art key" aria-hidden="true">
      <div className="key-dev">
        <span className="key-label">your device</span>
        <svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
          <circle cx="22" cy="32" r="11" />
          <path d="M33 32h24M49 32v8M42 32v6" />
        </svg>
        <span className="key-pk">private key</span>
      </div>
      <span className="key-out">
        <span className="key-arrow" />
        <span className="key-only">only this leaves</span>
        <code>
          {address.slice(0, 8)}…{address.slice(-4)}
        </code>
      </span>
    </div>
  );
}

/** The same rule in plain words and in the charter's own fields. */
export function WordsArt() {
  return (
    <div className="art words" aria-hidden="true">
      <p className="words-say">
        Owners can remove a founder without cause. For that,{" "}
        <mark className="w1">more than two thirds</mark> of the votes cast must be yes,{" "}
        <mark className="w2">at least half</mark> of all votes must take part.
      </p>
      <pre className="words-code">
        {'founder_remove: {\n  by: "vote",\n  '}
        <mark className="w1">threshold_bp: 6666</mark>
        {",\n  "}
        <mark className="w2">quorum_bp: 5000</mark>
        {"\n}"}
      </pre>
    </div>
  );
}

/** A seat's term, with the window for a renewal vote at its end. */
export function TermArt({ term, window }: { term: number; window: number }) {
  const w = (window / term) * 100;
  return (
    <div className="art term-art" aria-hidden="true">
      <div className="term-track">
        <span className="term-fill" />
        <span className="term-win" style={{ width: `${Math.max(w, 3).toFixed(1)}%` }} />
      </div>
      <div className="term-scale">
        <span>seated</span>
        <span>
          {(term / BLOCKS_PER_YEAR).toFixed(0)} years later: renewed by vote, or the seat ends
        </span>
      </div>
    </div>
  );
}

/** What a founder keeps when a seat ends: the vested part stays, the rest is cancelled. */
export function KeepArt({ accelerate }: { accelerate: number }) {
  return (
    <div className="art keep" aria-hidden="true">
      <div className="keep-row">
        <span className="keep-l">before</span>
        <span className="keep-bar">
          <i className="v" style={{ width: "40%" }} />
          <i className="u" style={{ width: "60%" }} />
        </span>
      </div>
      <div className="keep-row">
        <span className="keep-l">seat ends</span>
        <span className="keep-bar">
          <i className="v" style={{ width: "40%" }} />
          {accelerate > 0 ? (
            <i className="a" style={{ width: `${((60 * accelerate) / 10_000).toFixed(1)}%` }} />
          ) : null}
          <i className="x" style={{ flex: 1 }} />
        </span>
      </div>
      <div className="keep-key">
        <span>
          <i className="v" /> vested, kept
        </span>
        {accelerate > 0 ? (
          <span>
            <i className="a" /> vests at once, if removed without cause
          </span>
        ) : null}
        <span>
          <i className="x" /> cancelled
        </span>
      </div>
    </div>
  );
}
