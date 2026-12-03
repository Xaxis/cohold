/**
 * The charter a new venture starts from. Protective by default: terms that end, removal by owners,
 * amendment harder than anything it could weaken, quarterly reports, no super-voting. Every value
 * is a starting point the founders can change in the builder, with the linter watching.
 */
import type { Address, Charter, DecisionRule, Vesting } from "./types.ts";
import { BLOCKS_PER_MONTH, BLOCKS_PER_WEEK, BLOCKS_PER_YEAR } from "./vesting.ts";

const vote = (threshold_bp: number, quorum_bp: number, founder_consent = false): DecisionRule => ({
  by: "vote",
  threshold_bp,
  quorum_bp,
  founder_consent,
});

export const QUARTER_BLOCKS = 3 * BLOCKS_PER_MONTH;

/** The grace a host witness gets by default: a week of silence before it stops counting. */
export const WITNESS_GRACE_BLOCKS = 1008;

/** `witness`: the host that will publish the venture's records, if it witnesses them (D16). */
export function defaultCharter(witness: Address | null = null): Charter {
  return {
    version: 1,
    registrar: { by: "founders", threshold: "majority" },
    witness: witness ? { address: witness, grace_blocks: WITNESS_GRACE_BLOCKS } : null,
    classes: [
      {
        id: "common",
        name: "Common",
        authorized: 100_000_000,
        votes_per_share: 1,
        sunset: null,
        liquidation_rank: 0,
      },
    ],
    founders: {
      term_blocks: 2 * BLOCKS_PER_YEAR,
      renewal_window_blocks: 4 * BLOCKS_PER_WEEK,
      on_leave: "cancel_unvested",
      accelerate_on_removal_without_cause_bp: 2500,
      vested_shares_survive_removal: true,
    },
    decisions: {
      general: vote(5000, 3334),
      spend: vote(5000, 3334),
      issue: vote(5000, 5000),
      amend: vote(7500, 5000),
      founder_renew: vote(5000, 3334),
      founder_remove: vote(6666, 5000),
      founder_remove_cause: vote(5000, 3334),
      founder_appoint: vote(5000, 3334),
      milestone: vote(5000, 3334),
      sale: vote(6666, 5000),
      dissolve: vote(7500, 5000),
    },
    voting: { min_period_blocks: BLOCKS_PER_WEEK, unvested_votes: true },
    protections: {
      preemptive_rights: true,
      report_every_blocks: QUARTER_BLOCKS,
      conflict_disclosure: true,
    },
    treasury: {
      spend_vote_above_sats: 10_000_000,
      signers: [],
      threshold: 0,
      report_every_blocks: QUARTER_BLOCKS,
    },
    transfers: {
      lockup_blocks: BLOCKS_PER_YEAR,
      rofr_blocks: 2 * BLOCKS_PER_WEEK,
      holders: "approved",
    },
    exits: { drag_along_bp: 7500, tag_along: true },
    clauses: [],
  };
}

/** Four years, one-year cliff, monthly steps: the usual founder schedule, counted in blocks. */
export function defaultVesting(start: number): Vesting {
  return {
    start,
    cliff_blocks: BLOCKS_PER_YEAR,
    duration_blocks: 4 * BLOCKS_PER_YEAR,
    period_blocks: BLOCKS_PER_MONTH,
    milestones: [],
  };
}
