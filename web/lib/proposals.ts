/**
 * What a proposal can do if it passes, and which of the charter's decisions may decide it. The
 * proposal page and the MCP tools offer the same choices; the fold checks them again.
 */
import type { DecisionKey } from "@cohold/protocol";

export type Kind =
  | "none"
  | "amend"
  | "issue"
  | "remove_founder"
  | "renew_founder"
  | "appoint_founder"
  | "spend";

export const KIND_WORDS: Record<Kind, string> = {
  none: "A decision with no automatic effect",
  amend: "Change the charter",
  issue: "Issue new shares",
  remove_founder: "Remove a founder",
  renew_founder: "Renew a founder's term",
  appoint_founder: "Appoint a new founder",
  spend: "Approve spending",
};

/** The decisions that may decide each kind; the first is the usual one. */
export const DECISIONS_FOR: Record<Kind, DecisionKey[]> = {
  none: ["general", "sale", "dissolve", "spend"],
  amend: ["amend"],
  issue: ["issue"],
  remove_founder: ["founder_remove", "founder_remove_cause"],
  renew_founder: ["founder_renew"],
  appoint_founder: ["founder_appoint"],
  spend: ["spend"],
};
