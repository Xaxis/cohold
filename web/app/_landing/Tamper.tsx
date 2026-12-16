"use client";

/**
 * The landing's register, open for editing: the demo venture's real holdings, and its seal drawn
 * from the real state root. Change any holding and the page folds the state again in the browser
 * (stateRootOf, the verifier's own function): the root, and so the seal, come out different, and
 * the register no longer matches what its founders signed. "Put it back" restores it.
 */
import { stateRootOf, type VentureState } from "@cohold/protocol";
import { useDeferredValue, useId, useMemo, useState } from "react";
import { fmt, short } from "@/components/format";
import { Seal } from "@/components/Seal";

const pct = (n: number, total: number) =>
  total ? `${((n / total) * 100).toFixed(1).replace(/\.0$/, "")}%` : "";

/** The root in four groups of sixteen, every character that differs from the signed one marked. */
function Root({ root, signed }: { root: string; signed: string }) {
  return (
    <code className="tp-root">
      {[0, 16, 32, 48].map((at) => (
        <span key={at}>
          {Array.from(root.slice(at, at + 16), (c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a hash's characters are fixed by position
            <span key={i} className={c === signed[at + i] ? undefined : "x"}>
              {c}
            </span>
          ))}
        </span>
      ))}
    </code>
  );
}

export function Tamper({
  state,
  signedRoot,
  formed,
  tip,
  slug,
}: {
  /** The venture's confirmed state, exactly as the verifier folds it. */
  state: VentureState;
  /** stateRootOf(state), computed on the server. */
  signedRoot: string;
  formed: number;
  tip: number;
  slug: string;
}) {
  const signed = state.holders.map((h) => h.outstanding);
  const [held, setHeld] = useState<number[]>(signed);
  const later = useDeferredValue(held);
  const ids = useId();
  const root = useMemo(() => {
    if (later.every((n, i) => n === signed[i])) return signedRoot;
    const next = structuredClone(state);
    next.holders.forEach((h, i) => {
      h.outstanding = later[i] ?? h.outstanding;
    });
    next.totals.outstanding = next.holders.reduce((n, h) => n + h.outstanding, 0);
    return stateRootOf(next);
  }, [later, state, signed, signedRoot]);
  const same = root === signedRoot;
  const total = held.reduce((n, x) => n + x, 0);
  const founders = state.holders.map((h) => h.names[0] ?? short(h.address, 6));
  const changed = held.findIndex((n, i) => n !== signed[i]);
  const set = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 12);
    setHeld((was) => was.map((n, k) => (k === i ? Number(digits || "0") : n)));
  };

  return (
    <div className={`tp${same ? "" : " broken"}`}>
      <div className="tp-seal">
        <Seal hex={root} size={560} label="STATE ROOT" turning detail={0.9} />
      </div>
      <div className="tp-sheet">
        <div className="tp-head">
          <span>
            Register of <a href={`/v/${slug}`}>{state.name}</a>
          </span>
          <span className="block">block {fmt(tip)}</span>
        </div>
        <table className="tp-table">
          <caption className="sr-only">
            {state.name}&apos;s holders. Each holding can be edited to see the root change.
          </caption>
          <thead>
            <tr>
              <th scope="col">Holder</th>
              <th scope="col" className="tp-key">
                Key
              </th>
              <th scope="col" className="r">
                Shares
              </th>
              <th scope="col" className="r">
                Of all
              </th>
            </tr>
          </thead>
          <tbody>
            {state.holders.map((h, i) => (
              <tr key={h.address} className={`o${String(i % 6)}`}>
                <th scope="row">
                  <label htmlFor={`${ids}-${String(i)}`}>{founders[i]}</label>
                </th>
                <td className="tp-key">{short(h.address, 6)}</td>
                <td className="r">
                  <input
                    id={`${ids}-${String(i)}`}
                    className={held[i] === signed[i] ? undefined : "edited"}
                    inputMode="numeric"
                    autoComplete="off"
                    spellCheck={false}
                    value={fmt(held[i] ?? 0)}
                    onChange={(e) => set(i, e.target.value)}
                  />
                </td>
                <td className="r num tp-pc">{pct(held[i] ?? 0, total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="tp-foot">
          <span className="label">State root</span>
          <Root root={root} signed={signedRoot} />
          <p className="tp-say" aria-live="polite">
            {same ? (
              <>
                <b>Matches.</b> {founders.join(" and ")} signed this register at block {fmt(formed)}
                . Change a number above.
              </>
            ) : (
              <>
                <b>Doesn&apos;t match.</b> Nobody signed a register where {founders[changed]} holds{" "}
                {fmt(held[changed] ?? 0)}. Every verifier would refuse it.{" "}
                <button type="button" className="btn small" onClick={() => setHeld(signed)}>
                  Put it back
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
