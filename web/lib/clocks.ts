/**
 * What falls due next in a venture, counted in blocks: vesting, founder terms and renewals, votes
 * closing, the founders' next update. Pure, so the venture page and the MCP tools show the same.
 */
import { nextVestingHeight, type VentureState } from "@cohold/protocol";

export interface Due {
  h: number;
  what: string;
  kind: "clk" | "vote";
}

/** What falls due after block `at`, soonest first: vesting, terms, renewals, votes, updates. */
export function clocksOf(s: VentureState, at: number): Due[] {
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
