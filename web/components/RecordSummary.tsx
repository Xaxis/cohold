/**
 * What a record does, in plain words, with its consequences worked out against the venture as it
 * stands: who gains or loses voting power, what a founder keeps, which clauses change. Shown
 * before anyone signs and on the record's own page after.
 */
import {
  type Action,
  blocksToWords,
  DECISION_NAMES,
  type Issuance,
  lint,
  type RecordBody,
  ruleText,
  type VentureState,
} from "@cohold/protocol";
import { CharterText } from "./CharterText";
import { fmt, pctOf, short, whenBlock } from "./format";
import { ScrollX } from "./ScrollX";

const nameOf = (s: VentureState | null, a: string) =>
  s?.holders.find((h) => h.address === a)?.names[0] ??
  s?.seats.find((x) => x.address === a)?.name ??
  short(a, 6);

function vestingWords(i: Issuance): string {
  const v = i.vesting;
  if (!v) return "fully vested";
  const parts = [`vests over ${blocksToWords(v.duration_blocks)}`];
  if (v.cliff_blocks) parts.push(`${blocksToWords(v.cliff_blocks)} cliff`);
  parts.push(`every ${blocksToWords(v.period_blocks).replace(/^about /, "")}`);
  if (v.milestones.length) parts.push(`${String(v.milestones.length)} milestone(s)`);
  return parts.join(", ");
}

export function Issuances({ list }: { list: Issuance[] }) {
  return (
    <ScrollX label="Shares this record issues">
      <table>
        <thead>
          <tr>
            <th>To</th>
            <th className="r">Shares</th>
            <th>Class</th>
            <th>Vesting</th>
          </tr>
        </thead>
        <tbody>
          {list.map((i, n) => (
            <tr key={`${i.holder}-${String(n)}`}>
              <td>
                {i.name}
                <div className="hash">{short(i.holder, 10)}</div>
              </td>
              <td className="r num">{fmt(i.shares)}</td>
              <td>{i.class}</td>
              <td className="small">{vestingWords(i)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollX>
  );
}

/** Voting power before and after an issue, for everyone it touches. */
function Dilution({ s, list }: { s: VentureState; list: Issuance[] }) {
  const before = new Map(s.holders.map((h) => [h.address, h.votes]));
  const vps = new Map(s.charter.classes.map((c) => [c.id, c.votes_per_share]));
  const after = new Map(before);
  for (const i of list)
    after.set(i.holder, (after.get(i.holder) ?? 0) + i.shares * (vps.get(i.class) ?? 1));
  const tb = s.totals.votes;
  const ta = [...after.values()].reduce((a, b) => a + b, 0);
  return (
    <ScrollX label="Votes before and after">
      <table>
        <thead>
          <tr>
            <th>Owner</th>
            <th className="r">Votes now</th>
            <th className="r">After</th>
          </tr>
        </thead>
        <tbody>
          {[...after.keys()].map((a) => (
            <tr key={a}>
              <td>{nameOf(s, a) || list.find((i) => i.holder === a)?.name}</td>
              <td className="r num">{pctOf(before.get(a) ?? 0, tb)}</td>
              <td className="r num">{pctOf(after.get(a) ?? 0, ta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollX>
  );
}

export function ActionConsequences({ s, action }: { s: VentureState; action: Action }) {
  switch (action.type) {
    case "amend": {
      const findings = lint(action.charter).filter((f) => f.level !== "info");
      return (
        <div className="stack">
          <p className="small muted" style={{ margin: 0 }}>
            The charter would read like this. Struck text goes; underlined text is new.
          </p>
          <CharterText charter={action.charter} before={s.charter} />
          {findings.length ? (
            <div className="stack">
              {findings.map((f) => (
                <p
                  key={f.code}
                  className={`note small ${f.level === "danger" ? "danger" : "warn"}`}
                  style={{ margin: 0 }}
                >
                  {f.text}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      );
    }
    case "issue":
      return (
        <div className="stack">
          <Issuances list={action.issuances} />
          <p className="kicker" style={{ marginTop: 8 }}>
            Voting power
          </p>
          <Dilution s={s} list={action.issuances} />
          {s.charter.protections.preemptive_rights ? (
            <p className="small note">
              Owners have pre-emptive rights: they may buy in before these shares go to anyone else.
            </p>
          ) : null}
        </div>
      );
    case "remove_founder": {
      const lots = s.lots.filter((l) => l.holder === action.address);
      const p = s.charter.founders;
      const unvested = lots.reduce((n, l) => n + l.now.unvested, 0);
      const vested = lots.reduce((n, l) => n + l.now.vested, 0);
      const accel = Math.floor((unvested * p.accelerate_on_removal_without_cause_bp) / 10_000);
      return (
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li>{nameOf(s, action.address)} leaves their founder seat.</li>
          <li>
            They keep their {fmt(vested)} vested shares. Vested shares always survive removal.
          </li>
          <li>
            Without cause, {fmt(accel)} of their {fmt(unvested)} unvested shares vest at once
            {p.on_leave === "cancel_unvested"
              ? `; the other ${fmt(unvested - accel)} are cancelled.`
              : "; the rest keep vesting."}
          </li>
        </ul>
      );
    }
    case "renew_founder": {
      const seat = s.seats.find((x) => x.address === action.address);
      return (
        <p className="small" style={{ margin: 0 }}>
          {nameOf(s, action.address)} serves term {action.term}, another{" "}
          {blocksToWords(s.charter.founders.term_blocks)}
          {seat
            ? `, from block ${fmt(seat.term_end)} to ${fmt(seat.term_end + s.charter.founders.term_blocks)}`
            : ""}
          .
        </p>
      );
    }
    case "appoint_founder":
      return (
        <p className="small" style={{ margin: 0 }}>
          {action.founder.name} ({action.founder.role}) takes a founder seat for a term of{" "}
          {blocksToWords(s.charter.founders.term_blocks)}.
        </p>
      );
    case "milestone": {
      const lot = s.lots.find((l) => l.id === action.lot);
      const m = lot?.vesting?.milestones.find((x) => x.id === action.milestone);
      return (
        <p className="small" style={{ margin: 0 }}>
          {m
            ? `“${m.title}” counts as met: ${fmt(m.shares)} of ${lot?.name ?? "the holder"}'s shares vest.`
            : "Unknown milestone."}
        </p>
      );
    }
    case "spend":
      return (
        <p className="small" style={{ margin: 0 }}>
          Spend {(action.sats / 1e8).toLocaleString("en-US", { maximumFractionDigits: 8 })} BTC to{" "}
          <span className="hash">{action.to}</span> for: {action.purpose}
        </p>
      );
  }
}

/** A clause as a sentence of its own: capitalised, and ended with a full stop. */
const sentence = (t: string) =>
  `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;

export function RecordSummary({
  body,
  s,
  tip,
  inVote = false,
}: {
  body: RecordBody;
  s: VentureState | null;
  tip: number;
  /** On the vote's own page, which titles the vote and counts its close itself. */
  inVote?: boolean;
}) {
  switch (body.type) {
    case "formation":
      return (
        <div className="stack">
          <p style={{ margin: 0 }}>
            Forms <strong>{body.name}</strong>
            {body.entity
              ? ` (${body.entity.legal_name}, ${body.entity.jurisdiction})`
              : " (no legal entity named yet)"}{" "}
            with{" "}
            {body.founders.length === 1
              ? "one founder"
              : `${String(body.founders.length)} founders`}
            , under the charter below, from block {fmt(body.height)}.
          </p>
          <Issuances list={body.issuances} />
        </div>
      );
    case "issue":
      return (
        <div className="stack">
          <p style={{ margin: 0 }}>
            Issues new shares
            {body.authority === "founders" ? " on the founders' authority" : " as the owners voted"}
            .
          </p>
          {s ? (
            <ActionConsequences s={s} action={{ type: "issue", issuances: body.issuances }} />
          ) : (
            <Issuances list={body.issuances} />
          )}
        </div>
      );
    case "proposal":
      return (
        <div className="stack">
          {inVote ? null : <h3 style={{ margin: 0 }}>{body.title}</h3>}
          {body.text ? <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{body.text}</p> : null}
          <p className="small muted" style={{ margin: 0 }}>
            Decision: {DECISION_NAMES[body.decision]}.
            {s ? ` ${sentence(ruleText(s.charter.decisions[body.decision]))}` : ""}
            {inVote
              ? null
              : ` Voting ${body.closes > tip ? "closes" : "closed"} ${whenBlock(body.closes, tip)}.`}
          </p>
          {s && body.action ? <ActionConsequences s={s} action={body.action} /> : null}
        </div>
      );
    case "resolution":
      return (
        <p style={{ margin: 0 }}>
          Records the result of a vote (
          {body.basis === "consent" ? "carried early by yes votes" : "counted after it closed"}):
          yes {fmt(body.tally.yes)}, no {fmt(body.tally.no)}, abstain {fmt(body.tally.abstain)} of{" "}
          {fmt(body.tally.total)} votes.{" "}
          <strong>{body.tally.passed ? "Passed." : "Did not pass."}</strong>
        </p>
      );
    case "ballot":
      return (
        <p style={{ margin: 0 }}>
          A vote of <strong>{body.choice}</strong> by {nameOf(s, body.voter)}.
        </p>
      );
    case "milestone":
      return (
        <p style={{ margin: 0 }}>
          Confirms milestone “{body.milestone}” was met. {body.evidence}
        </p>
      );
    case "rekey":
      return (
        <p style={{ margin: 0 }}>
          Moves everything held by <span className="hash">{short(body.from, 10)}</span> to the new
          key <span className="hash">{short(body.to, 10)}</span>.
        </p>
      );
    case "resign":
      return <p style={{ margin: 0 }}>{nameOf(s, body.address)} resigns their founder seat.</p>;
    case "checkpoint":
      return (
        <p style={{ margin: 0 }}>
          The witness lists {fmt(body.seen.length)} signature{body.seen.length === 1 ? "" : "s"}{" "}
          published since {body.prev ? "its previous checkpoint" : "the venture formed"}, as of
          block {fmt(body.height)}.
        </p>
      );
    case "update":
      return (
        <div>
          <h3>{body.title}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{body.text}</p>
        </div>
      );
  }
}
