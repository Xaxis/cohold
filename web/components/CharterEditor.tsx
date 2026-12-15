"use client";
/**
 * Editing a charter's rules: used by the builder before formation, and by amendments after it.
 */
import {
  BLOCKS_PER_DAY,
  BLOCKS_PER_MONTH,
  BLOCKS_PER_WEEK,
  BLOCKS_PER_YEAR,
  blocksToWords,
  type Charter,
  DECISION_NAMES,
  type DecisionKey,
  type DecisionRule,
  defaultCharter,
} from "@cohold/protocol";
import { useState } from "react";
import { ruleCounts } from "@/lib/votes";
import { fmt } from "./format";
import { RuleGlyph } from "./RuleGlyph";

const KEYS = Object.keys(DECISION_NAMES) as DecisionKey[];

export function Num({
  label,
  value,
  onChange,
  min = 0,
  step = 1,
  hint,
  id,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  step?: number;
  hint?: string;
  id: string;
}) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(Math.max(min, Math.floor(Number(e.target.value) || 0)))}
      />
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

/** A span of blocks entered in a natural unit. */
export function Span({
  label,
  blocks,
  onChange,
  id,
  units = ["weeks", "months", "years"],
}: {
  label: string;
  blocks: number;
  onChange: (b: number) => void;
  id: string;
  units?: ("days" | "weeks" | "months" | "years")[];
}) {
  const per = {
    days: BLOCKS_PER_DAY,
    weeks: BLOCKS_PER_WEEK,
    months: BLOCKS_PER_MONTH,
    years: BLOCKS_PER_YEAR,
  };
  const best =
    [...units].reverse().find((u) => blocks % per[u] === 0 && blocks >= per[u]) ??
    units[0] ??
    "days";
  const [unit, setUnit] = useState<keyof typeof per>(best);
  const n = Math.round((blocks / per[unit]) * 100) / 100;
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
        <input
          id={id}
          type="number"
          min={0}
          step="any"
          value={n}
          onChange={(e) =>
            onChange(Math.max(0, Math.round((Number(e.target.value) || 0) * per[unit])))
          }
        />
        <select
          aria-label={`${label} unit`}
          value={unit}
          onChange={(e) => setUnit(e.target.value as keyof typeof per)}
          style={{ width: "auto" }}
        >
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
      <p className="hint">
        {blocksToWords(blocks)} · {fmt(blocks)} blocks
      </p>
    </div>
  );
}

export function Pct({
  label,
  bp,
  onChange,
  id,
  min = 0,
  max = 10000,
}: {
  label: string;
  bp: number;
  onChange: (bp: number) => void;
  id: string;
  min?: number;
  max?: number;
}) {
  return (
    <div>
      <label htmlFor={id}>
        {label}: <span className="num">{(bp / 100).toFixed(bp % 100 ? 2 : 0)}%</span>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={50}
        value={bp}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function RuleEditor({
  k,
  rule,
  onChange,
}: {
  k: DecisionKey;
  rule: DecisionRule;
  onChange: (r: DecisionRule) => void;
}) {
  return (
    <fieldset className="card" style={{ padding: "14px 16px", boxShadow: "none" }}>
      <legend className="small" style={{ fontWeight: 600, padding: "0 4px" }}>
        {DECISION_NAMES[k].charAt(0).toUpperCase() + DECISION_NAMES[k].slice(1)}
      </legend>
      <div className="rule-ed">
        <div>
          <div className="row small" role="radiogroup" aria-label="Who decides">
            <label className="row" style={{ fontWeight: 400, margin: 0, gap: 6 }}>
              <input
                type="radio"
                name={`by-${k}`}
                checked={rule.by === "vote"}
                onChange={() =>
                  onChange({
                    by: "vote",
                    threshold_bp: 5000,
                    quorum_bp: 3334,
                    founder_consent: false,
                  })
                }
              />
              Owners vote
            </label>
            <label className="row" style={{ fontWeight: 400, margin: 0, gap: 6 }}>
              <input
                type="radio"
                name={`by-${k}`}
                checked={rule.by === "founders"}
                onChange={() => onChange({ by: "founders" })}
              />
              Founders decide
            </label>
          </div>
          {rule.by === "vote" ? (
            <div className="fields" style={{ marginTop: 10 }}>
              <Pct
                id={`t-${k}`}
                label="Passes with more than"
                bp={rule.threshold_bp}
                min={0}
                // "More than all" votes cast can never pass, so the highest step is 99.5%.
                max={9950}
                onChange={(b) => onChange({ ...rule, threshold_bp: b })}
              />
              <Pct
                id={`q-${k}`}
                label="Quorum"
                bp={rule.quorum_bp}
                onChange={(b) => onChange({ ...rule, quorum_bp: b })}
              />
              <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
                <input
                  type="checkbox"
                  checked={rule.founder_consent}
                  onChange={(e) => onChange({ ...rule, founder_consent: e.target.checked })}
                />
                Every seated founder must also agree
              </label>
            </div>
          ) : null}
        </div>
        <div className="rule-ed-glyph">
          <RuleGlyph rule={rule} size={84} />
          <span className="small muted num">
            {rule.by === "founders"
              ? "every founder"
              : `${String(ruleCounts(rule).cast)} vote · ${String(ruleCounts(rule).yes)} yes`}
          </span>
        </div>
      </div>
    </fieldset>
  );
}

/** Two rules that decide alike, whatever order their fields were stored in. */
function sameRule(a: DecisionRule, b: DecisionRule): boolean {
  if (a.by !== b.by) return false;
  if (a.by === "founders" || b.by === "founders") return true;
  return (
    a.threshold_bp === b.threshold_bp &&
    a.quorum_bp === b.quorum_bp &&
    a.founder_consent === b.founder_consent
  );
}

export function CharterEditor({
  charter: c,
  onChange,
  base,
}: {
  charter: Charter;
  onChange: (c: Charter) => void;
  /** What "changed" is measured against: the defaults for a draft, the current charter for an amendment. */
  base?: Charter;
}) {
  const setC = (f: (c: Charter) => Charter) => onChange(f(structuredClone(c)));
  const from = base ?? defaultCharter();
  // One decision's editor open at a time; the rest read as a line each.
  const [open, setOpen] = useState<DecisionKey | null>(null);
  return (
    <>
      <section className="card stack">
        <h2>Founder terms</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Founders serve terms. A term that isn't renewed by vote lapses on its own: no one has to
          act for owners to get a say.
        </p>
        <div className="fields">
          <Span
            id="term"
            label="Term"
            blocks={c.founders.term_blocks}
            onChange={(b) =>
              setC((x) => {
                x.founders.term_blocks = b;
                return x;
              })
            }
          />
          <Span
            id="window"
            label="Renewal vote opens before the end"
            blocks={c.founders.renewal_window_blocks}
            onChange={(b) =>
              setC((x) => {
                x.founders.renewal_window_blocks = b;
                return x;
              })
            }
            units={["days", "weeks", "months"]}
          />
          <div>
            <label htmlFor="leave">When a founder leaves</label>
            <select
              id="leave"
              value={c.founders.on_leave}
              onChange={(e) =>
                setC((x) => {
                  x.founders.on_leave = e.target.value as Charter["founders"]["on_leave"];
                  return x;
                })
              }
            >
              <option value="cancel_unvested">Unvested shares are cancelled</option>
              <option value="keep_vesting">Shares keep vesting</option>
            </select>
          </div>
          <Pct
            id="acc"
            label="Vests at once if removed without cause"
            bp={c.founders.accelerate_on_removal_without_cause_bp}
            onChange={(b) =>
              setC((x) => {
                x.founders.accelerate_on_removal_without_cause_bp = b;
                return x;
              })
            }
          />
        </div>
      </section>

      <section className="card stack">
        <h2>Who decides what</h2>
        <p className="small muted" style={{ margin: 0 }}>
          A vote passes when yes is more than the threshold of the votes cast, and enough votes were
          cast to meet the quorum. Founders vote their shares like everyone else.
        </p>
        <ul className="rule-rows">
          {KEYS.map((k) => {
            const r = c.decisions[k];
            const changed = !sameRule(r, from.decisions[k]);
            const name = DECISION_NAMES[k].charAt(0).toUpperCase() + DECISION_NAMES[k].slice(1);
            return (
              <li key={k} className={open === k ? "open" : undefined}>
                <div className="rule-row">
                  <RuleGlyph rule={r} size={48} />
                  <span className="rule-row-say">
                    <strong>{name}</strong>
                    <span className="small muted">
                      {r.by === "founders"
                        ? "Founders decide: every seated founder must agree."
                        : `${String(ruleCounts(r).cast)} vote, ${String(ruleCounts(r).yes)} yes${r.founder_consent ? ", and every founder agrees" : ""}`}
                    </span>
                  </span>
                  {changed ? <span className="pill warn">changed</span> : null}
                  <button
                    type="button"
                    className="btn ghost small"
                    aria-expanded={open === k}
                    aria-controls={`rule-${k}`}
                    onClick={() => setOpen(open === k ? null : k)}
                  >
                    {open === k ? "Done" : "Change"}
                    <span className="sr-only"> {DECISION_NAMES[k]}</span>
                  </button>
                </div>
                {open === k ? (
                  <div id={`rule-${k}`}>
                    <RuleEditor
                      k={k}
                      rule={r}
                      onChange={(next) =>
                        setC((x) => {
                          x.decisions[k] = next;
                          return x;
                        })
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="fields">
          <Span
            id="minp"
            label="Votes stay open at least"
            blocks={c.voting.min_period_blocks}
            units={["days", "weeks"]}
            onChange={(b) =>
              setC((x) => {
                x.voting.min_period_blocks = Math.max(1, b);
                return x;
              })
            }
          />
          <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
            <input
              type="checkbox"
              checked={c.voting.unvested_votes}
              onChange={(e) =>
                setC((x) => {
                  x.voting.unvested_votes = e.target.checked;
                  return x;
                })
              }
            />
            Unvested shares vote
          </label>
        </div>
      </section>

      <section className="card stack">
        <h2>Owner protections</h2>
        <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
          <input
            type="checkbox"
            checked={c.protections.preemptive_rights}
            onChange={(e) =>
              setC((x) => {
                x.protections.preemptive_rights = e.target.checked;
                return x;
              })
            }
          />
          Owners may buy into new issues before anyone else
        </label>
        <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
          <input
            type="checkbox"
            checked={c.protections.conflict_disclosure}
            onChange={(e) =>
              setC((x) => {
                x.protections.conflict_disclosure = e.target.checked;
                return x;
              })
            }
          />
          Founders disclose conflicts of interest
        </label>
        <div className="fields">
          <Span
            id="rep"
            label="Founders report to owners every"
            blocks={c.protections.report_every_blocks}
            onChange={(b) =>
              setC((x) => {
                x.protections.report_every_blocks = b;
                return x;
              })
            }
          />
          <Num
            id="spend"
            label="Spending above this needs a vote (sats)"
            value={c.treasury.spend_vote_above_sats}
            step={100000}
            onChange={(n) =>
              setC((x) => {
                x.treasury.spend_vote_above_sats = n;
                return x;
              })
            }
            hint={`${(c.treasury.spend_vote_above_sats / 1e8).toLocaleString("en-US", { maximumFractionDigits: 8 })} BTC`}
          />
          <Span
            id="lock"
            label="Shares can't be sold for"
            blocks={c.transfers.lockup_blocks}
            onChange={(b) =>
              setC((x) => {
                x.transfers.lockup_blocks = b;
                return x;
              })
            }
          />
          <Pct
            id="drag"
            label="Drag-along threshold"
            bp={c.exits.drag_along_bp}
            onChange={(b) =>
              setC((x) => {
                x.exits.drag_along_bp = b;
                return x;
              })
            }
          />
        </div>
        <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
          <input
            type="checkbox"
            checked={c.exits.tag_along}
            onChange={(e) =>
              setC((x) => {
                x.exits.tag_along = e.target.checked;
                return x;
              })
            }
          />
          If founders sell, every owner may sell on the same terms
        </label>
      </section>

      <section className="card stack">
        <h2>Anything else</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Clauses in your own words. They are signed with the rest, but no machine enforces them.
        </p>
        {c.clauses.map((cl, i) => (
          <div key={`cl-${String(i)}`} className="stack">
            <input
              aria-label="Clause title"
              value={cl.title}
              placeholder="Title"
              onChange={(e) =>
                setC((x) => {
                  (x.clauses[i] as (typeof x.clauses)[number]).title = e.target.value;
                  return x;
                })
              }
            />
            <textarea
              aria-label="Clause text"
              value={cl.text}
              onChange={(e) =>
                setC((x) => {
                  (x.clauses[i] as (typeof x.clauses)[number]).text = e.target.value;
                  return x;
                })
              }
            />
            <button
              type="button"
              className="btn small ghost"
              onClick={() =>
                setC((x) => {
                  x.clauses.splice(i, 1);
                  return x;
                })
              }
            >
              Remove clause
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn small"
          onClick={() =>
            setC((x) => {
              x.clauses.push({ title: "", text: "" });
              return x;
            })
          }
        >
          Add a clause
        </button>
      </section>
    </>
  );
}
