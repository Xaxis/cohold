"use client";

import {
  type Action,
  blocksToWords,
  type Charter,
  DECISION_NAMES,
  type DecisionKey,
  type ProposalBody,
  ruleText,
  type VentureState,
} from "@cohold/protocol";
import { useMemo, useState } from "react";
import { CharterEditor, Span } from "@/components/CharterEditor";
import { fmt } from "@/components/format";
import { ActionConsequences } from "@/components/RecordSummary";
import { RuleGlyph } from "@/components/RuleGlyph";
import { messageOf, post } from "@/lib/api";
import { STANDARD_VESTING } from "@/lib/draft";
import { DECISIONS_FOR, KIND_WORDS, type Kind } from "@/lib/proposals";

export function Propose({ s, tip, slug }: { s: VentureState; tip: number; slug: string }) {
  const [kind, setKind] = useState<Kind>("none");
  const [decision, setDecision] = useState<DecisionKey>("general");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [period, setPeriod] = useState(Math.max(s.charter.voting.min_period_blocks, 1008));
  const [charter, setCharter] = useState<Charter>(() => ({
    ...structuredClone(s.charter),
    version: s.charter.version + 1,
  }));
  const [holder, setHolder] = useState({ address: "", name: "", shares: 100_000, vesting: false });
  const seated = s.seats.filter(
    (x) => x.status === "seated" || (x.status === "lapsed" && x.ended_at === x.term_end),
  );
  const [who, setWho] = useState(seated[0]?.address ?? "");
  const [founder, setFounder] = useState({ address: "", name: "", role: "Founder" });
  const [spend, setSpend] = useState({ sats: 1_000_000, to: "", purpose: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const action: Action | null = useMemo(() => {
    switch (kind) {
      case "none":
        return null;
      case "amend":
        return { type: "amend", charter };
      case "issue":
        return {
          type: "issue",
          issuances: [
            {
              holder: holder.address.trim(),
              name: holder.name.trim(),
              class: s.charter.classes[0]?.id ?? "common",
              shares: holder.shares,
              vesting: holder.vesting ? { start: tip, ...STANDARD_VESTING, milestones: [] } : null,
              register_ref: "",
            },
          ],
        };
      case "remove_founder":
        return { type: "remove_founder", address: who };
      case "renew_founder": {
        const seat = s.seats.find((x) => x.address === who);
        return { type: "renew_founder", address: who, term: (seat?.term ?? 0) + 1 };
      }
      case "appoint_founder":
        return {
          type: "appoint_founder",
          founder: {
            address: founder.address.trim(),
            name: founder.name.trim(),
            role: founder.role.trim() || "Founder",
          },
        };
      case "spend":
        return {
          type: "spend",
          sats: spend.sats,
          to: spend.to.trim(),
          purpose: spend.purpose.trim(),
        };
    }
  }, [kind, charter, holder, who, founder, spend, s, tip]);

  function choose(k: Kind) {
    setKind(k);
    setDecision(DECISIONS_FOR[k][0] as DecisionKey);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const body: ProposalBody = {
      cohold: 1,
      type: "proposal",
      venture: s.venture,
      prev: s.head,
      height: tip,
      decision,
      title: title.trim(),
      text: text.trim(),
      action,
      closes: tip + period,
    };
    const r = await post("/api/records", { body });
    if (!r.ok) {
      setBusy(false);
      return setError(messageOf(r, "Couldn't prepare the proposal."));
    }
    // Stays busy while the page leaves for the signing page.
    window.location.assign(`/r/${String(r.data.id)}`);
  }

  const min = s.charter.voting.min_period_blocks;
  return (
    <div className="grid two">
      <div className="stack">
        <section className="card stack">
          <div className="field">
            <label htmlFor="kind">What should happen if it passes?</label>
            <select id="kind" value={kind} onChange={(e) => choose(e.target.value as Kind)}>
              {(Object.keys(KIND_WORDS) as Kind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_WORDS[k]}
                </option>
              ))}
            </select>
          </div>
          {DECISIONS_FOR[kind].length > 1 ? (
            <div className="field">
              <label htmlFor="dec">Decided as</label>
              <select
                id="dec"
                value={decision}
                onChange={(e) => setDecision(e.target.value as DecisionKey)}
              >
                {DECISIONS_FOR[kind].map((d) => (
                  <option key={d} value={d}>
                    {DECISION_NAMES[d]}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="title">Title</label>
            <input
              id="title"
              value={title}
              maxLength={140}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="text">Why</label>
            <textarea id="text" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Span
            id="period"
            label="Voting stays open for"
            blocks={period}
            units={["days", "weeks"]}
            onChange={setPeriod}
          />
          {/* Checked, not clamped: clamping as someone types turns "14" into 7 and then 74. */}
          <p className={period < min ? "hint error" : "hint"} style={{ margin: 0 }}>
            The charter requires at least {blocksToWords(min)}.{" "}
            {period < min ? "Make it longer to propose." : `Closes at block ${fmt(tip + period)}.`}
          </p>
        </section>

        {kind === "issue" ? (
          <section className="card stack">
            <h2>New shares</h2>
            <div className="field">
              <label htmlFor="ha">Their Bitcoin address</label>
              <input
                id="ha"
                value={holder.address}
                onChange={(e) => setHolder({ ...holder, address: e.target.value })}
                placeholder="bc1…"
              />
              <p className="hint">They sign to accept the shares, so it must be a key they hold.</p>
            </div>
            <div className="fields">
              <div>
                <label htmlFor="hn">Name</label>
                <input
                  id="hn"
                  value={holder.name}
                  onChange={(e) => setHolder({ ...holder, name: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="hs">Shares</label>
                <input
                  id="hs"
                  type="number"
                  min={1}
                  value={holder.shares}
                  onChange={(e) =>
                    setHolder({
                      ...holder,
                      shares: Math.max(1, Math.floor(Number(e.target.value) || 0)),
                    })
                  }
                />
              </div>
            </div>
            <label className="row small" style={{ fontWeight: 400, gap: 6 }}>
              <input
                type="checkbox"
                checked={holder.vesting}
                onChange={(e) => setHolder({ ...holder, vesting: e.target.checked })}
              />
              Vest over 4 years with a 1-year cliff
            </label>
          </section>
        ) : null}
        {kind === "remove_founder" || kind === "renew_founder" ? (
          <section className="card stack">
            <label htmlFor="who">Founder</label>
            <select id="who" value={who} onChange={(e) => setWho(e.target.value)}>
              {seated.map((x) => (
                <option key={x.address} value={x.address}>
                  {x.name} ({x.status}, term {x.term} ends at {fmt(x.term_end)})
                </option>
              ))}
            </select>
          </section>
        ) : null}
        {kind === "appoint_founder" ? (
          <section className="card stack">
            <div className="field">
              <label htmlFor="fa">Their Bitcoin address</label>
              <input
                id="fa"
                value={founder.address}
                onChange={(e) => setFounder({ ...founder, address: e.target.value })}
              />
            </div>
            <div className="fields">
              <div>
                <label htmlFor="fnm">Name</label>
                <input
                  id="fnm"
                  value={founder.name}
                  onChange={(e) => setFounder({ ...founder, name: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="frl">Role</label>
                <input
                  id="frl"
                  value={founder.role}
                  onChange={(e) => setFounder({ ...founder, role: e.target.value })}
                />
              </div>
            </div>
          </section>
        ) : null}
        {kind === "spend" ? (
          <section className="card stack">
            <div className="fields">
              <div>
                <label htmlFor="sa">Amount (sats)</label>
                <input
                  id="sa"
                  type="number"
                  min={1}
                  value={spend.sats}
                  onChange={(e) =>
                    setSpend({
                      ...spend,
                      sats: Math.max(1, Math.floor(Number(e.target.value) || 0)),
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="st">To</label>
                <input
                  id="st"
                  value={spend.to}
                  onChange={(e) => setSpend({ ...spend, to: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="sp">Purpose</label>
              <input
                id="sp"
                value={spend.purpose}
                onChange={(e) => setSpend({ ...spend, purpose: e.target.value })}
              />
            </div>
          </section>
        ) : null}
        {kind === "amend" ? (
          <CharterEditor
            charter={charter}
            base={s.charter}
            onChange={(c) => setCharter({ ...c, version: s.charter.version + 1 })}
          />
        ) : null}
      </div>
      <aside
        className="stack"
        style={{
          position: "sticky",
          top: 76,
          alignSelf: "start",
          maxHeight: "calc(100vh - 92px)",
          overflowY: "auto",
        }}
      >
        <section className="card stack">
          <p className="kicker" style={{ margin: 0 }}>
            How it&apos;s decided
          </p>
          <div className="prop-rule">
            <RuleGlyph rule={s.charter.decisions[decision]} size={96} />
            <p style={{ margin: 0 }}>
              For {DECISION_NAMES[decision]}, {ruleText(s.charter.decisions[decision])}.
            </p>
          </div>
        </section>
        <section className="card stack">
          <p className="kicker" style={{ margin: 0 }}>
            If it passes
          </p>
          {action ? (
            <ActionConsequences s={s} action={action} />
          ) : (
            <p className="small" style={{ margin: 0 }}>
              The decision is recorded. Nothing changes automatically.
            </p>
          )}
        </section>
        <button
          type="button"
          className="btn seal"
          disabled={busy || !title.trim() || period < min}
          onClick={() => void submit()}
        >
          {busy ? "Preparing…" : "Review and sign the proposal"}
        </button>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <p className="small muted">
          <a href={`/v/${slug}`}>Back to the venture</a>
        </p>
      </aside>
    </div>
  );
}
