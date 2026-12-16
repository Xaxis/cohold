"use client";

/**
 * One clause of the default charter, on the bench. Pick a decision, move how many must say yes and
 * how many must take part, or hand it to the founders alone: the sentence is the protocol's own
 * (explain), the hundred dots are the rule drawn, the field below is what the software enforces,
 * and the protocol's lint says when a setting would hurt the people who back the venture.
 */
import {
  type Charter,
  type DecisionKey,
  type DecisionRule,
  defaultCharter,
  explain,
  lint,
} from "@cohold/protocol";
import { useId, useMemo, useState } from "react";
import { RuleGlyph } from "@/components/RuleGlyph";

const PICKS: { key: DecisionKey; name: string }[] = [
  { key: "founder_remove", name: "Remove a founder" },
  { key: "issue", name: "Issue new shares" },
  { key: "amend", name: "Change the charter" },
  { key: "sale", name: "Sell the company" },
  { key: "general", name: "Ordinary resolution" },
];

/** Snaps a slider's basis points to the fractions the charter's sentences name. */
const snap = (bp: number) => {
  for (const at of [3334, 5000, 6666, 7500]) if (Math.abs(bp - at) <= 120) return at;
  return bp;
};

const pctOf = (bp: number) => `${(bp / 100).toFixed(bp % 100 ? 2 : 0)}%`;

export function RuleBench() {
  const base = useMemo(() => defaultCharter(), []);
  const [key, setKey] = useState<DecisionKey>("founder_remove");
  const [rules, setRules] = useState<Charter["decisions"]>(base.decisions);
  const rule = rules[key];
  const ids = useId();
  const charter = useMemo<Charter>(() => ({ ...base, decisions: rules }), [base, rules]);
  const sentence = useMemo(
    () => explain(charter).find((s) => s.path === `decisions.${key}`)?.text ?? "",
    [charter, key],
  );
  const findings = useMemo(
    () => lint(charter).filter((f) => f.path === `decisions.${key}` && f.level !== "info"),
    [charter, key],
  );
  const put = (next: DecisionRule) => setRules((r) => ({ ...r, [key]: next }));
  const changed = JSON.stringify(rule) !== JSON.stringify(base.decisions[key]);
  const vote = rule.by === "vote" ? rule : null;

  return (
    <div className="rb">
      <fieldset className="rb-picks">
        <legend className="sr-only">Pick a decision from the default charter</legend>
        {PICKS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={p.key === key}
            onClick={() => setKey(p.key)}
          >
            {p.name}
            {JSON.stringify(rules[p.key]) !== JSON.stringify(base.decisions[p.key]) ? (
              <>
                <i aria-hidden="true" />
                <span className="sr-only"> (changed)</span>
              </>
            ) : null}
          </button>
        ))}
      </fieldset>
      <div className="rb-panel">
        <div className="rb-glyph">
          <RuleGlyph rule={rule} size={300} />
          <p className="glyph-key">
            <span>
              <i /> must say yes
            </span>
            <span>
              <i className="cast" /> must take part
            </span>
            <span>
              <i className="out" /> may stay away
            </span>
          </p>
        </div>
        <div className="rb-work">
          <p className="rb-sentence" aria-live="polite">
            {sentence}
          </p>
          <fieldset className="rb-who">
            <legend className="label">Who decides</legend>
            <button
              type="button"
              aria-pressed={rule.by === "vote"}
              onClick={() =>
                put(
                  base.decisions[key].by === "vote" ? base.decisions[key] : base.decisions.general,
                )
              }
            >
              The owners, by vote
            </button>
            <button
              type="button"
              aria-pressed={rule.by === "founders"}
              onClick={() => put({ by: "founders" })}
            >
              The founders alone
            </button>
          </fieldset>
          {vote ? (
            <div className="rb-sliders">
              <label htmlFor={`${ids}-yes`}>
                <span>Yes needed, of the votes cast</span>
                <output className="num">more than {pctOf(vote.threshold_bp)}</output>
              </label>
              <input
                id={`${ids}-yes`}
                type="range"
                min={0}
                max={9900}
                step={50}
                value={vote.threshold_bp}
                onChange={(e) => put({ ...vote, threshold_bp: snap(Number(e.target.value)) })}
              />
              <label htmlFor={`${ids}-q`}>
                <span>Taking part, of all votes</span>
                <output className="num">at least {pctOf(vote.quorum_bp)}</output>
              </label>
              <input
                id={`${ids}-q`}
                type="range"
                min={0}
                max={10000}
                step={50}
                value={vote.quorum_bp}
                onChange={(e) => put({ ...vote, quorum_bp: snap(Number(e.target.value)) })}
              />
            </div>
          ) : null}
          <pre className="rb-field">
            <code>
              {`decisions.${key} = ${JSON.stringify(rule)
                .replace(/"(\w+)":/g, "$1: ")
                .replace(/,/g, ", ")}`}
            </code>
          </pre>
          <ul className="rb-findings" aria-live="polite">
            {findings.map((f) => (
              <li key={f.code} className={f.level}>
                <b>{f.level === "danger" ? "Dangerous" : "Worth a look"}</b> {f.text}
              </li>
            ))}
          </ul>
          {changed ? (
            <button
              type="button"
              className="btn small ghost"
              onClick={() => put(base.decisions[key])}
            >
              Back to the default
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
