/**
 * The record and charter shapes. Every number is an integer: shares, sats, block heights and
 * basis points (1 bp = 0.01%, so 5000 is one half and 10000 is all). Every address is a mainnet
 * Bitcoin address (bc1q, bc1p, 3 or 1), the same identity OC Stamp uses.
 */

/** Basis points, 0 to 10000. */
export type Bp = number;
export type Height = number;
export type Address = string;
/** 64 lowercase hex: the SHA-256 of a record body's canonical JSON. */
export type RecordId = string;

// ---------------------------------------------------------------------------------------------
// The charter
// ---------------------------------------------------------------------------------------------

export interface ShareClass {
  /** Short id, [a-z][a-z0-9_]{0,23}. Referenced by issuances. */
  id: string;
  name: string;
  /** Most shares of this class that may ever be outstanding. */
  authorized: number;
  /** Votes each share carries, 0 for non-voting. */
  votes_per_share: number;
  /** Super-voting must end: after this many blocks from formation, each share carries `then` votes. */
  sunset: { after_blocks: number; then_votes_per_share: number } | null;
  /** Rank in a sale or dissolution: 0 is paid first. Equal ranks share pro rata. */
  liquidation_rank: number;
}

/** Who decides, for one kind of decision. */
export type DecisionRule =
  | { by: "founders" } // every seated founder signs
  | { by: "vote"; threshold_bp: Bp; quorum_bp: Bp; founder_consent: boolean };

export const DECISIONS = [
  "general",
  "spend",
  "issue",
  "amend",
  "founder_renew",
  "founder_remove",
  "founder_remove_cause",
  "founder_appoint",
  "milestone",
  "sale",
  "dissolve",
] as const;
export type DecisionKey = (typeof DECISIONS)[number];

export interface FounderPolicy {
  /** Length of one founder term, in blocks. 52,560 blocks is about a year. */
  term_blocks: number;
  /** The renewal vote opens this many blocks before a term ends. */
  renewal_window_blocks: number;
  /** When a founder's seat ends (lapsed, removed or resigned) their unvested shares... */
  on_leave: "cancel_unvested" | "keep_vesting";
  /** Basis points of unvested shares that vest at once when a founder is removed without cause. */
  accelerate_on_removal_without_cause_bp: Bp;
  /** Losing a seat never takes vested shares. This is fixed, and stated so nobody wonders. */
  vested_shares_survive_removal: true;
}

export interface Protections {
  /** Owners may buy their pro rata share of any new issuance before outsiders. */
  preemptive_rights: boolean;
  /** Founders must post a signed update at least this often, in blocks. 0 means never required. */
  report_every_blocks: number;
  /** Founders must disclose any conflict of interest before a vote that touches it. */
  conflict_disclosure: boolean;
}

export interface TreasuryRules {
  /** Spending above this many sats in one decision needs the `spend` decision rule. */
  spend_vote_above_sats: number;
  /** Signers of the treasury's multisig, by address, and how many must sign. Empty: no treasury yet. */
  signers: Address[];
  threshold: number;
  /** A treasury report is due at least this often, in blocks. 0: none required. */
  report_every_blocks: number;
}

export interface TransferRules {
  /** No share may change hands for this many blocks after it is issued. */
  lockup_blocks: number;
  /** The company may buy shares offered to an outsider on the same terms within this window. */
  rofr_blocks: number;
  /** Who may hold shares: anyone, or only addresses the company has approved (eligibility, KYC). */
  holders: "anyone" | "approved";
}

export interface ExitRules {
  /** Holders of this share of votes can require everyone to join a sale. 0: no drag-along. */
  drag_along_bp: Bp;
  /** Minority holders may join any sale of a controlling stake on the same terms. */
  tag_along: boolean;
}

/**
 * Who keeps the register of shareholders: only these keys can change who owns what (issue, rekey).
 * Governance (proposals, ballots, resolutions) never needs them, so a registrar cannot block a vote.
 * `founders`: any `threshold` seated founders, or a majority of them. `keys`: named keys, e.g. a
 * transfer agent's.
 */
export type Registrar =
  | { by: "founders"; threshold: number | "majority" }
  | { by: "keys"; addresses: Address[]; threshold: number };

/**
 * The publication witness (DECISIONS D16). It lists each signature it publishes in a signed,
 * chained checkpoint, and a signature counts from the later of its own anchor and the first
 * checkpoint that lists it. A record signed and anchored in private, then revealed later, so takes
 * effect late instead of rewriting what others already built on.
 */
export interface Witness {
  address: Address;
  /**
   * The witness checkpoints at least this often, even with nothing new. After a longer silence it
   * no longer counts: signatures it never listed count from their anchors, but never from before
   * the silence ran out.
   */
  grace_blocks: number;
}

export interface Charter {
  /** The charter's own version: 1 for the first adopted, +1 at each amendment. */
  version: number;
  registrar: Registrar;
  /** null: no witness, and a signature counts from its anchor alone. Fixed for the venture's life. */
  witness: Witness | null;
  classes: ShareClass[];
  founders: FounderPolicy;
  decisions: Record<DecisionKey, DecisionRule>;
  voting: {
    /** A proposal's voting period is at least this many blocks (1,008 is about a week). */
    min_period_blocks: number;
    /** Whether shares that have not vested yet carry their votes (restricted stock usually does). */
    unvested_votes: boolean;
  };
  protections: Protections;
  treasury: TreasuryRules;
  transfers: TransferRules;
  exits: ExitRules;
  /** Plain-language clauses with no machine rule. Each is shown as "not machine-checked". */
  clauses: { title: string; text: string }[];
}

// ---------------------------------------------------------------------------------------------
// Shares and vesting
// ---------------------------------------------------------------------------------------------

export interface Milestone {
  /** Unique within the issuance, [a-z0-9_-]{1,32}. */
  id: string;
  title: string;
  shares: number;
  /** Who can say it happened: a holder vote (decision `milestone`), or one named counterparty. */
  resolver: { by: "vote" } | { by: "signature"; address: Address };
  /** If unresolved by this height the milestone's shares can never vest. null: no deadline. */
  deadline: Height | null;
}

export interface Vesting {
  /** Height vesting starts counting from (the vesting commencement). */
  start: Height;
  /** Nothing time-based vests before start + cliff_blocks. */
  cliff_blocks: number;
  /** All time-based shares have vested at start + duration_blocks. */
  duration_blocks: number;
  /** Shares vest in steps of this many blocks (4,380 is about a month). */
  period_blocks: number;
  /** Shares that vest by milestone instead of by time. Their total comes out of the lot. */
  milestones: Milestone[];
}

export interface Issuance {
  holder: Address;
  /** A display name the holder chose. Never a legal name: that lives in the private register. */
  name: string;
  class: string;
  shares: number;
  /** null: fully vested on issue. */
  vesting: Vesting | null;
  /**
   * SHA-256 hex of the holder's private register entry (legal name, address, tax status, salted),
   * kept by the company. Publicly it proves an entry exists without revealing it. "" if none yet.
   */
  register_ref: string;
}

// ---------------------------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------------------------

export interface Entity {
  legal_name: string;
  /** ISO 3166-2 style: US-DE, US-WY, MH, KY, GB... */
  jurisdiction: string;
  form: "c_corp" | "llc" | "duna" | "dao_llc" | "foundation" | "cooperative" | "other";
  registration: string;
  /** Formation documents, by hash. Each should in turn reference this charter by its record id. */
  documents: { title: string; sha256: string }[];
}

export interface FounderSeat {
  address: Address;
  name: string;
  role: string;
}

export interface FormationBody {
  cohold: 1;
  type: "formation";
  /** The venture's name, as people know it. */
  name: string;
  /** 32 lowercase hex chosen at random, so two ventures never share an id. */
  nonce: string;
  /** The tip the signers saw when they signed. Founder terms count from here. */
  height: Height;
  entity: Entity | null;
  founders: FounderSeat[];
  charter: Charter;
  issuances: Issuance[];
}

/** Actions a passed proposal enacts. */
export type Action =
  | { type: "amend"; charter: Charter }
  | { type: "issue"; issuances: Issuance[] }
  | { type: "remove_founder"; address: Address }
  | { type: "appoint_founder"; founder: FounderSeat }
  | { type: "renew_founder"; address: Address; term: number }
  | { type: "milestone"; lot: string; milestone: string }
  | { type: "spend"; sats: number; to: string; purpose: string };

interface RegisterBase {
  cohold: 1;
  /** The formation record's id. */
  venture: RecordId;
  /** The register entry this one follows. */
  prev: RecordId;
  /** The tip the signer saw when signing. Bounded below by the anchor: see SPEC section on time. */
  height: Height;
}

export interface IssueBody extends RegisterBase {
  type: "issue";
  /** "founders": every seated founder signs. A record id: the resolution that authorized it. */
  authority: "founders" | RecordId;
  issuances: Issuance[];
}

export interface ProposalBody extends RegisterBase {
  type: "proposal";
  decision: DecisionKey;
  title: string;
  text: string;
  action: Action | null;
  /** Ballots anchored at or before this height count. */
  closes: Height;
}

export interface ResolutionBody extends RegisterBase {
  type: "resolution";
  proposal: RecordId;
  /** "deadline": counted after `closes`. "consent": yes votes already carry it, counted early. */
  basis: "deadline" | "consent";
  /** Every ballot counted, sorted by id. Omitting a valid one makes the resolution invalid. */
  ballots: RecordId[];
  tally: Tally;
}

export interface MilestoneBody extends RegisterBase {
  type: "milestone";
  lot: string;
  milestone: string;
  evidence: string;
}

export interface RekeyBody extends RegisterBase {
  type: "rekey";
  from: Address;
  to: Address;
}

export interface ResignBody extends RegisterBase {
  type: "resign";
  address: Address;
}

export type RegisterBody =
  | IssueBody
  | ProposalBody
  | ResolutionBody
  | MilestoneBody
  | RekeyBody
  | ResignBody;

/** Detached statements: not in the register chain. */
export interface BallotBody {
  cohold: 1;
  type: "ballot";
  venture: RecordId;
  proposal: RecordId;
  voter: Address;
  choice: "yes" | "no" | "abstain";
}

export interface UpdateBody {
  cohold: 1;
  type: "update";
  venture: RecordId;
  title: string;
  text: string;
  /** The tip the author saw. */
  height: Height;
}

/**
 * A witness's checkpoint: the signatures it has published for a venture since its previous one.
 * Signed by the charter's witness alone. Each witness keeps one chain per venture; two checkpoints
 * after the same one are proof it equivocated.
 */
export interface CheckpointBody {
  cohold: 1;
  type: "checkpoint";
  venture: RecordId;
  /** The witness's previous checkpoint for this venture, or null for its first. */
  prev: RecordId | null;
  /** The tip the witness saw. */
  height: Height;
  /** Signatures first published since `prev`, each `<record id>:<address>`, sorted, once each. */
  seen: string[];
}

export type DetachedBody = BallotBody | UpdateBody | CheckpointBody;
export type RecordBody = FormationBody | RegisterBody | DetachedBody;
export type RecordType = RecordBody["type"];

export interface Tally {
  yes: number;
  no: number;
  abstain: number;
  /** All voting weight at the snapshot, cast or not. */
  total: number;
  passed: boolean;
}
