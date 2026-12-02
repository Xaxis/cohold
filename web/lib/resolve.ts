/**
 * Building the resolution that records a vote's result, the same way the fold will check it:
 * after the close, every counting ballot (deadline); before it, the ballots that already carry it
 * (consent).
 */
import {
  count,
  type ProposalState,
  type ResolutionBody,
  type VentureState,
} from "@cohold/protocol";

export type Resolvable = { ok: true; body: ResolutionBody } | { ok: false; why: string };

export function resolutionFor(s: VentureState, p: ProposalState, tip: number): Resolvable {
  if (p.status === "resolved") return { ok: false, why: "This vote is already recorded." };
  const counted = p.ballots.filter((b) => b.counted);
  const base = {
    cohold: 1 as const,
    type: "resolution" as const,
    venture: s.venture,
    prev: s.head,
    height: tip,
    proposal: p.id,
  };
  if (tip > p.closes) {
    if (p.ballots.some((b) => b.anchored === null && b.note === "waiting for its Bitcoin anchor"))
      return { ok: false, why: "Some ballots are still waiting for their Bitcoin anchor." };
    return {
      ok: true,
      body: {
        ...base,
        basis: "deadline",
        ballots: counted.map((b) => b.id).sort(),
        tally: p.tally,
      },
    };
  }
  const tally = count(
    p.rule,
    p.weights,
    p.total,
    p.founders,
    counted.map((b) => ({ voter: b.voter, choice: b.choice, id: b.id })),
    "consent",
  );
  if (!tally.passed)
    return { ok: false, why: "The vote is open, and the yes votes don't carry it yet." };
  return {
    ok: true,
    body: { ...base, basis: "consent", ballots: counted.map((b) => b.id).sort(), tally },
  };
}

/** What passing needs, and how far the count is from it, in plain words. */
export function passingWords(p: ProposalState): string {
  const r = p.rule;
  const t = p.tally;
  if (r.by === "founders")
    return "The founders decide this one: every seated founder must vote yes.";
  const cast = t.yes + t.no + t.abstain;
  const quorumNeed = Math.ceil((r.quorum_bp * t.total) / 10_000);
  const parts: string[] = [];
  parts.push(
    `Passes when yes is more than ${(r.threshold_bp / 100).toString()}% of yes and no votes`,
  );
  if (r.quorum_bp)
    parts.push(`and at least ${(r.quorum_bp / 100).toString()}% of all votes are cast`);
  if (r.founder_consent) parts.push("and every seated founder votes yes");
  let now = "";
  if (cast < quorumNeed)
    now = ` ${(quorumNeed - cast).toLocaleString("en-US")} more votes must be cast to reach the quorum.`;
  else if (!t.passed) {
    const need = Math.floor((r.threshold_bp * (t.yes + t.no)) / 10_000) + 1 - t.yes;
    if (need > 0) now = ` About ${need.toLocaleString("en-US")} more yes votes would carry it.`;
  }
  return `${parts.join(" ")}.${now}`;
}
