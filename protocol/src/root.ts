/**
 * The state root: the SHA-256 of a canonical summary of a venture's state at a height. The app shows
 * it beside every figure; the verifier recomputes it from public records. Equal roots mean the two
 * agree on every holding, vote, seat and register entry, byte for byte.
 */
import { canonicalJson, sha256Hex } from "./canonical.ts";
import type { VentureState } from "./fold.ts";

export function summarize(s: VentureState) {
  return {
    cohold_state: 1,
    venture: s.venture,
    at: s.at,
    provisional: s.provisional,
    head: s.head,
    charter_version: s.charter.version,
    classes: s.classes.map((c) => ({
      id: c.id,
      outstanding: c.outstanding,
      authorized: c.authorized,
      votes_per_share: c.votes_per_share,
    })),
    holders: s.holders.map((h) => ({
      address: h.address,
      by_class: h.by_class,
      outstanding: h.outstanding,
      vested: h.vested,
      votes: h.votes,
    })),
    seats: s.seats.map((x) => ({
      address: x.address,
      status: x.status,
      term: x.term,
      term_end: x.term_end,
      ended_at: x.ended_at,
    })),
    proposals: s.proposals.map((p) => ({
      id: p.id,
      status: p.status,
      tally: p.tally,
      passed: p.passed,
      enacted: p.enacted,
      resolution: p.resolution,
    })),
    register: s.entries
      .filter((e) => e.status === "applied")
      .map((e) => ({ id: e.id, type: e.type, effective: e.effective })),
  };
}

export function stateRootOf(s: VentureState): string {
  return sha256Hex(canonicalJson(summarize(s)));
}
