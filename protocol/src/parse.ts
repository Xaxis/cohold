/**
 * Parsing record bodies at the edge. Anything that reaches the fold has passed through here, so
 * the fold can trust shapes and ranges. Errors name the exact path. No dependencies on purpose:
 * the verifier should be small enough to read.
 */
import { decodeAddress } from "@orangecheck/bip322";
import type {
  Action,
  BallotBody,
  Charter,
  CheckpointBody,
  DecisionKey,
  DecisionRule,
  Entity,
  FormationBody,
  FounderSeat,
  Issuance,
  Milestone,
  RecordBody,
  Registrar,
  ShareClass,
  Tally,
  Vesting,
  Witness,
} from "./types.ts";
import { DECISIONS } from "./types.ts";

export class ParseError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "ParseError";
    this.path = path;
  }
}

type Obj = Record<string, unknown>;

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const CLASS_ID = /^[a-z][a-z0-9_]{0,23}$/;
const MILESTONE_ID = /^[a-z0-9_-]{1,32}$/;
/** Lot ids are `<issuing record id>:<index>`. */
export const LOT_ID = /^[0-9a-f]{64}:\d{1,4}$/;
export const MAX_SHARES = 1_000_000_000_000; // 10^12: room for any real cap table, far below 2^53
export const MAX_HEIGHT = 10_000_000;

function obj(v: unknown, path: string, keys: readonly string[]): Obj {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new ParseError(path, "expected an object");
  const o = v as Obj;
  for (const k of Object.keys(o)) {
    if (!keys.includes(k)) throw new ParseError(`${path}.${k}`, "unknown field");
  }
  for (const k of keys) {
    if (!(k in o)) throw new ParseError(`${path}.${k}`, "missing");
  }
  return o;
}

function str(v: unknown, path: string, max: number, min = 0): string {
  if (typeof v !== "string") throw new ParseError(path, "expected a string");
  // A lone surrogate has no UTF-8 form, so it could not be signed or hashed as written.
  if (!v.isWellFormed()) throw new ParseError(path, "must be well-formed text");
  if (v.length < min)
    throw new ParseError(
      path,
      min === 1 ? "must not be empty" : `at least ${String(min)} characters`,
    );
  if (v.length > max) throw new ParseError(path, `at most ${String(max)} characters`);
  if (v !== v.normalize("NFC")) throw new ParseError(path, "must be NFC-normalized text");
  return v;
}

function int(v: unknown, path: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v))
    throw new ParseError(path, "expected an integer");
  if (v < min || v > max)
    throw new ParseError(path, `must be between ${String(min)} and ${String(max)}`);
  return v;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") throw new ParseError(path, "expected true or false");
  return v;
}

function oneOf<T extends string>(v: unknown, path: string, options: readonly T[]): T {
  if (typeof v !== "string" || !options.includes(v as T)) {
    throw new ParseError(path, `expected one of ${options.join(", ")}`);
  }
  return v as T;
}

function arr(v: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw new ParseError(path, "expected an array");
  if (v.length > max) throw new ParseError(path, `at most ${String(max)} items`);
  return v;
}

function hex64(v: unknown, path: string): string {
  if (typeof v !== "string" || !HEX64.test(v))
    throw new ParseError(path, "expected 64 lowercase hex characters");
  return v;
}

/** A mainnet address in the form OC Stamp accepts: P2WPKH, P2SH-P2WPKH, P2TR or P2PKH. */
export function address(v: unknown, path: string): string {
  if (typeof v !== "string") throw new ParseError(path, "expected a Bitcoin address");
  const d = decodeAddress(v);
  if (d?.network !== "mainnet") throw new ParseError(path, "not a mainnet Bitcoin address");
  // Bech32 addresses must be lowercase: the decoder refuses any other case.
  if (d.type === "p2wsh") throw new ParseError(path, "P2WSH addresses cannot sign");
  return v;
}

const bp = (v: unknown, path: string) => int(v, path, 0, 10_000);
const height = (v: unknown, path: string) => int(v, path, 0, MAX_HEIGHT);
const blocks = (v: unknown, path: string) => int(v, path, 0, MAX_HEIGHT);
const shares = (v: unknown, path: string) => int(v, path, 1, MAX_SHARES);

/** A witness may go quiet for a day at the least and a year at the most before it stops counting. */
export const WITNESS_GRACE = { min: 144, max: 52_560 } as const;

function witness(v: unknown, path: string): Witness | null {
  if (v === null) return null;
  const o = obj(v, path, ["address", "grace_blocks"]);
  return {
    address: address(o.address, `${path}.address`),
    grace_blocks: int(o.grace_blocks, `${path}.grace_blocks`, WITNESS_GRACE.min, WITNESS_GRACE.max),
  };
}

/** A checkpoint lists signatures as `<record id>:<address>`. */
const SEEN = /^([0-9a-f]{64}):(.+)$/;

function shareClass(v: unknown, path: string): ShareClass {
  const o = obj(v, path, [
    "id",
    "name",
    "authorized",
    "votes_per_share",
    "sunset",
    "liquidation_rank",
  ]);
  const id = str(o.id, `${path}.id`, 24, 1);
  if (!CLASS_ID.test(id))
    throw new ParseError(
      `${path}.id`,
      "lowercase letters, digits and _ only, starting with a letter",
    );
  let sunset: ShareClass["sunset"] = null;
  if (o.sunset !== null) {
    const s = obj(o.sunset, `${path}.sunset`, ["after_blocks", "then_votes_per_share"]);
    sunset = {
      after_blocks: blocks(s.after_blocks, `${path}.sunset.after_blocks`),
      then_votes_per_share: int(
        s.then_votes_per_share,
        `${path}.sunset.then_votes_per_share`,
        0,
        1000,
      ),
    };
  }
  return {
    id,
    name: str(o.name, `${path}.name`, 80, 1),
    authorized: int(o.authorized, `${path}.authorized`, 0, MAX_SHARES),
    votes_per_share: int(o.votes_per_share, `${path}.votes_per_share`, 0, 1000),
    sunset,
    liquidation_rank: int(o.liquidation_rank, `${path}.liquidation_rank`, 0, 100),
  };
}

function decisionRule(v: unknown, path: string): DecisionRule {
  if (v && typeof v === "object" && (v as Obj).by === "founders") {
    obj(v, path, ["by"]);
    return { by: "founders" };
  }
  const o = obj(v, path, ["by", "threshold_bp", "quorum_bp", "founder_consent"]);
  if (o.by !== "vote") throw new ParseError(`${path}.by`, "expected founders or vote");
  const threshold_bp = bp(o.threshold_bp, `${path}.threshold_bp`);
  if (threshold_bp === 0)
    throw new ParseError(`${path}.threshold_bp`, "a vote that needs no yes votes is not a vote");
  // A vote passes when yes is more than the threshold's share, so 10,000 would need more than all.
  if (threshold_bp === 10_000)
    throw new ParseError(
      `${path}.threshold_bp`,
      "a vote that needs more than all the votes can never pass",
    );
  return {
    by: "vote",
    threshold_bp,
    quorum_bp: bp(o.quorum_bp, `${path}.quorum_bp`),
    founder_consent: bool(o.founder_consent, `${path}.founder_consent`),
  };
}

function registrar(v: unknown, path: string): Registrar {
  if (v && typeof v === "object" && (v as Obj).by === "founders") {
    const o = obj(v, path, ["by", "threshold"]);
    return {
      by: "founders",
      threshold:
        o.threshold === "majority" ? "majority" : int(o.threshold, `${path}.threshold`, 1, 12),
    };
  }
  const o = obj(v, path, ["by", "addresses", "threshold"]);
  if (o.by !== "keys") throw new ParseError(`${path}.by`, "expected founders or keys");
  const addresses = arr(o.addresses, `${path}.addresses`, 15).map((a, i) =>
    address(a, `${path}.addresses[${String(i)}]`),
  );
  if (addresses.length === 0) throw new ParseError(`${path}.addresses`, "at least one key");
  if (new Set(addresses).size !== addresses.length)
    throw new ParseError(`${path}.addresses`, "duplicate key");
  return {
    by: "keys",
    addresses,
    threshold: int(o.threshold, `${path}.threshold`, 1, addresses.length),
  };
}

export function parseCharter(v: unknown, path = "charter"): Charter {
  const o = obj(v, path, [
    "version",
    "registrar",
    "witness",
    "classes",
    "founders",
    "decisions",
    "voting",
    "protections",
    "treasury",
    "transfers",
    "exits",
    "clauses",
  ]);
  const classes = arr(o.classes, `${path}.classes`, 8).map((c, i) =>
    shareClass(c, `${path}.classes[${String(i)}]`),
  );
  if (classes.length === 0) throw new ParseError(`${path}.classes`, "at least one share class");
  const ids = new Set<string>();
  for (const [i, c] of classes.entries()) {
    if (ids.has(c.id))
      throw new ParseError(`${path}.classes[${String(i)}].id`, "duplicate class id");
    ids.add(c.id);
  }
  const f = obj(o.founders, `${path}.founders`, [
    "term_blocks",
    "renewal_window_blocks",
    "on_leave",
    "accelerate_on_removal_without_cause_bp",
    "vested_shares_survive_removal",
  ]);
  if (f.vested_shares_survive_removal !== true) {
    throw new ParseError(
      `${path}.founders.vested_shares_survive_removal`,
      "must be true: a seat and its vested shares are separate",
    );
  }
  const term_blocks = int(f.term_blocks, `${path}.founders.term_blocks`, 144, MAX_HEIGHT);
  const renewal_window_blocks = blocks(
    f.renewal_window_blocks,
    `${path}.founders.renewal_window_blocks`,
  );
  if (renewal_window_blocks >= term_blocks) {
    throw new ParseError(`${path}.founders.renewal_window_blocks`, "must be shorter than a term");
  }
  const d = obj(o.decisions, `${path}.decisions`, DECISIONS);
  const decisions = {} as Record<DecisionKey, DecisionRule>;
  for (const k of DECISIONS) decisions[k] = decisionRule(d[k], `${path}.decisions.${k}`);
  const vt = obj(o.voting, `${path}.voting`, ["min_period_blocks", "unvested_votes"]);
  const pr = obj(o.protections, `${path}.protections`, [
    "preemptive_rights",
    "report_every_blocks",
    "conflict_disclosure",
  ]);
  const tr = obj(o.treasury, `${path}.treasury`, [
    "spend_vote_above_sats",
    "signers",
    "threshold",
    "report_every_blocks",
  ]);
  const signers = arr(tr.signers, `${path}.treasury.signers`, 15).map((a, i) =>
    address(a, `${path}.treasury.signers[${String(i)}]`),
  );
  if (new Set(signers).size !== signers.length)
    throw new ParseError(`${path}.treasury.signers`, "duplicate signer");
  const threshold = int(tr.threshold, `${path}.treasury.threshold`, 0, 15);
  if (signers.length > 0 && (threshold < 1 || threshold > signers.length)) {
    throw new ParseError(
      `${path}.treasury.threshold`,
      `must be between 1 and ${String(signers.length)}`,
    );
  }
  if (signers.length === 0 && threshold !== 0)
    throw new ParseError(`${path}.treasury.threshold`, "0 when there are no signers");
  const tf = obj(o.transfers, `${path}.transfers`, ["lockup_blocks", "rofr_blocks", "holders"]);
  const ex = obj(o.exits, `${path}.exits`, ["drag_along_bp", "tag_along"]);
  const clauses = arr(o.clauses, `${path}.clauses`, 50).map((c, i) => {
    const co = obj(c, `${path}.clauses[${String(i)}]`, ["title", "text"]);
    return {
      title: str(co.title, `${path}.clauses[${String(i)}].title`, 120, 1),
      text: str(co.text, `${path}.clauses[${String(i)}].text`, 4000, 1),
    };
  });
  return {
    version: int(o.version, `${path}.version`, 1, 1_000_000),
    registrar: registrar(o.registrar, `${path}.registrar`),
    witness: witness(o.witness, `${path}.witness`),
    classes,
    founders: {
      term_blocks,
      renewal_window_blocks,
      on_leave: oneOf(f.on_leave, `${path}.founders.on_leave`, [
        "cancel_unvested",
        "keep_vesting",
      ] as const),
      accelerate_on_removal_without_cause_bp: bp(
        f.accelerate_on_removal_without_cause_bp,
        `${path}.founders.accelerate_on_removal_without_cause_bp`,
      ),
      vested_shares_survive_removal: true,
    },
    decisions,
    voting: {
      min_period_blocks: int(
        vt.min_period_blocks,
        `${path}.voting.min_period_blocks`,
        1,
        MAX_HEIGHT,
      ),
      unvested_votes: bool(vt.unvested_votes, `${path}.voting.unvested_votes`),
    },
    protections: {
      preemptive_rights: bool(pr.preemptive_rights, `${path}.protections.preemptive_rights`),
      report_every_blocks: blocks(
        pr.report_every_blocks,
        `${path}.protections.report_every_blocks`,
      ),
      conflict_disclosure: bool(pr.conflict_disclosure, `${path}.protections.conflict_disclosure`),
    },
    treasury: {
      spend_vote_above_sats: int(
        tr.spend_vote_above_sats,
        `${path}.treasury.spend_vote_above_sats`,
        0,
        2_100_000_000_000_000,
      ),
      signers,
      threshold,
      report_every_blocks: blocks(tr.report_every_blocks, `${path}.treasury.report_every_blocks`),
    },
    transfers: {
      lockup_blocks: blocks(tf.lockup_blocks, `${path}.transfers.lockup_blocks`),
      rofr_blocks: blocks(tf.rofr_blocks, `${path}.transfers.rofr_blocks`),
      holders: oneOf(tf.holders, `${path}.transfers.holders`, ["anyone", "approved"] as const),
    },
    exits: {
      drag_along_bp: bp(ex.drag_along_bp, `${path}.exits.drag_along_bp`),
      tag_along: bool(ex.tag_along, `${path}.exits.tag_along`),
    },
    clauses,
  };
}

function milestone(v: unknown, path: string): Milestone {
  const o = obj(v, path, ["id", "title", "shares", "resolver", "deadline"]);
  const id = str(o.id, `${path}.id`, 32, 1);
  if (!MILESTONE_ID.test(id))
    throw new ParseError(`${path}.id`, "lowercase letters, digits, _ and - only");
  let resolver: Milestone["resolver"];
  const r = o.resolver as Obj | null;
  if (r && typeof r === "object" && r.by === "vote") {
    obj(r, `${path}.resolver`, ["by"]);
    resolver = { by: "vote" };
  } else {
    const ro = obj(r, `${path}.resolver`, ["by", "address"]);
    if (ro.by !== "signature")
      throw new ParseError(`${path}.resolver.by`, "expected vote or signature");
    resolver = { by: "signature", address: address(ro.address, `${path}.resolver.address`) };
  }
  return {
    id,
    title: str(o.title, `${path}.title`, 200, 1),
    shares: shares(o.shares, `${path}.shares`),
    resolver,
    deadline: o.deadline === null ? null : height(o.deadline, `${path}.deadline`),
  };
}

function vesting(v: unknown, path: string, total: number): Vesting {
  const o = obj(v, path, [
    "start",
    "cliff_blocks",
    "duration_blocks",
    "period_blocks",
    "milestones",
  ]);
  const duration_blocks = blocks(o.duration_blocks, `${path}.duration_blocks`);
  const cliff_blocks = blocks(o.cliff_blocks, `${path}.cliff_blocks`);
  const period_blocks = int(o.period_blocks, `${path}.period_blocks`, 1, MAX_HEIGHT);
  if (cliff_blocks > duration_blocks)
    throw new ParseError(
      `${path}.cliff_blocks`,
      "the cliff cannot be longer than the whole schedule",
    );
  if (duration_blocks > 0 && period_blocks > duration_blocks) {
    throw new ParseError(
      `${path}.period_blocks`,
      "a step cannot be longer than the whole schedule",
    );
  }
  const milestones = arr(o.milestones, `${path}.milestones`, 20).map((m, i) =>
    milestone(m, `${path}.milestones[${String(i)}]`),
  );
  const ids = new Set(milestones.map((m) => m.id));
  if (ids.size !== milestones.length)
    throw new ParseError(`${path}.milestones`, "duplicate milestone id");
  const msShares = milestones.reduce((s, m) => s + m.shares, 0);
  if (msShares > total)
    throw new ParseError(`${path}.milestones`, "milestones hold more shares than the lot");
  return {
    start: height(o.start, `${path}.start`),
    cliff_blocks,
    duration_blocks,
    period_blocks,
    milestones,
  };
}

export function parseIssuance(v: unknown, path: string): Issuance {
  const o = obj(v, path, ["holder", "name", "class", "shares", "vesting", "register_ref"]);
  const n = shares(o.shares, `${path}.shares`);
  const ref = o.register_ref;
  if (ref !== "" && (typeof ref !== "string" || !HEX64.test(ref))) {
    throw new ParseError(`${path}.register_ref`, "empty, or 64 lowercase hex");
  }
  return {
    holder: address(o.holder, `${path}.holder`),
    name: str(o.name, `${path}.name`, 80, 1),
    class: str(o.class, `${path}.class`, 24, 1),
    shares: n,
    vesting: o.vesting === null ? null : vesting(o.vesting, `${path}.vesting`, n),
    register_ref: ref as string,
  };
}

function founderSeat(v: unknown, path: string): FounderSeat {
  const o = obj(v, path, ["address", "name", "role"]);
  return {
    address: address(o.address, `${path}.address`),
    name: str(o.name, `${path}.name`, 80, 1),
    role: str(o.role, `${path}.role`, 80, 1),
  };
}

function entity(v: unknown, path: string): Entity {
  const o = obj(v, path, ["legal_name", "jurisdiction", "form", "registration", "documents"]);
  return {
    legal_name: str(o.legal_name, `${path}.legal_name`, 200, 1),
    jurisdiction: str(o.jurisdiction, `${path}.jurisdiction`, 12, 2),
    form: oneOf(o.form, `${path}.form`, [
      "c_corp",
      "llc",
      "duna",
      "dao_llc",
      "foundation",
      "cooperative",
      "other",
    ] as const),
    registration: str(o.registration, `${path}.registration`, 120),
    documents: arr(o.documents, `${path}.documents`, 30).map((d, i) => {
      const dp = `${path}.documents[${String(i)}]`;
      const dd = obj(d, dp, ["title", "sha256"]);
      return {
        title: str(dd.title, `${dp}.title`, 200, 1),
        sha256: hex64(dd.sha256, `${dp}.sha256`),
      };
    }),
  };
}

function action(v: unknown, path: string): Action {
  const t = (v as Obj | null)?.type;
  switch (t) {
    case "amend": {
      const o = obj(v, path, ["type", "charter"]);
      return { type: "amend", charter: parseCharter(o.charter, `${path}.charter`) };
    }
    case "issue": {
      const o = obj(v, path, ["type", "issuances"]);
      const list = arr(o.issuances, `${path}.issuances`, 200).map((x, i) =>
        parseIssuance(x, `${path}.issuances[${String(i)}]`),
      );
      if (list.length === 0) throw new ParseError(`${path}.issuances`, "at least one issuance");
      return { type: "issue", issuances: list };
    }
    case "remove_founder": {
      const o = obj(v, path, ["type", "address"]);
      return { type: "remove_founder", address: address(o.address, `${path}.address`) };
    }
    case "appoint_founder": {
      const o = obj(v, path, ["type", "founder"]);
      return { type: "appoint_founder", founder: founderSeat(o.founder, `${path}.founder`) };
    }
    case "renew_founder": {
      const o = obj(v, path, ["type", "address", "term"]);
      return {
        type: "renew_founder",
        address: address(o.address, `${path}.address`),
        term: int(o.term, `${path}.term`, 1, 10_000),
      };
    }
    case "milestone": {
      const o = obj(v, path, ["type", "lot", "milestone"]);
      const lot = str(o.lot, `${path}.lot`, 70, 1);
      if (!LOT_ID.test(lot)) throw new ParseError(`${path}.lot`, "expected <record id>:<index>");
      return { type: "milestone", lot, milestone: str(o.milestone, `${path}.milestone`, 32, 1) };
    }
    case "spend": {
      const o = obj(v, path, ["type", "sats", "to", "purpose"]);
      return {
        type: "spend",
        sats: int(o.sats, `${path}.sats`, 1, 2_100_000_000_000_000),
        to: str(o.to, `${path}.to`, 120, 1),
        purpose: str(o.purpose, `${path}.purpose`, 1000, 1),
      };
    }
    default:
      throw new ParseError(`${path}.type`, "unknown action");
  }
}

function tally(v: unknown, path: string): Tally {
  const o = obj(v, path, ["yes", "no", "abstain", "total", "passed"]);
  const n = (x: unknown, p: string) => int(x, p, 0, Number.MAX_SAFE_INTEGER);
  return {
    yes: n(o.yes, `${path}.yes`),
    no: n(o.no, `${path}.no`),
    abstain: n(o.abstain, `${path}.abstain`),
    total: n(o.total, `${path}.total`),
    passed: bool(o.passed, `${path}.passed`),
  };
}

const REG = ["cohold", "type", "venture", "prev", "height"] as const;

/** Parses any record body. Throws ParseError naming the first problem. */
export function parseBody(v: unknown): RecordBody {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new ParseError("body", "expected an object");
  const raw = v as Obj;
  if (raw.cohold !== 1) throw new ParseError("body.cohold", "unsupported version (expected 1)");
  const reg = (o: Obj) => ({
    cohold: 1 as const,
    venture: hex64(o.venture, "body.venture"),
    prev: hex64(o.prev, "body.prev"),
    height: height(o.height, "body.height"),
  });
  switch (raw.type) {
    case "formation": {
      const o = obj(v, "body", [
        "cohold",
        "type",
        "name",
        "nonce",
        "height",
        "entity",
        "founders",
        "charter",
        "issuances",
      ]);
      if (typeof o.nonce !== "string" || !HEX32.test(o.nonce))
        throw new ParseError("body.nonce", "expected 32 lowercase hex characters");
      const founders = arr(o.founders, "body.founders", 12).map((f, i) =>
        founderSeat(f, `body.founders[${String(i)}]`),
      );
      if (founders.length === 0) throw new ParseError("body.founders", "at least one founder");
      if (new Set(founders.map((f) => f.address)).size !== founders.length) {
        throw new ParseError("body.founders", "each founder needs their own address");
      }
      const body: FormationBody = {
        cohold: 1,
        type: "formation",
        name: str(o.name, "body.name", 80, 1),
        nonce: o.nonce,
        height: height(o.height, "body.height"),
        entity: o.entity === null ? null : entity(o.entity, "body.entity"),
        founders,
        charter: parseCharter(o.charter, "body.charter"),
        issuances: arr(o.issuances, "body.issuances", 200).map((x, i) =>
          parseIssuance(x, `body.issuances[${String(i)}]`),
        ),
      };
      return body;
    }
    case "issue": {
      const o = obj(v, "body", [...REG, "authority", "issuances"]);
      const issuances = arr(o.issuances, "body.issuances", 200).map((x, i) =>
        parseIssuance(x, `body.issuances[${String(i)}]`),
      );
      if (issuances.length === 0) throw new ParseError("body.issuances", "at least one issuance");
      const authority =
        o.authority === "founders" ? "founders" : hex64(o.authority, "body.authority");
      return { ...reg(o), type: "issue", authority, issuances };
    }
    case "proposal": {
      const o = obj(v, "body", [...REG, "decision", "title", "text", "action", "closes"]);
      return {
        ...reg(o),
        type: "proposal",
        decision: oneOf(o.decision, "body.decision", DECISIONS),
        title: str(o.title, "body.title", 200, 1),
        text: str(o.text, "body.text", 20_000),
        action: o.action === null ? null : action(o.action, "body.action"),
        closes: height(o.closes, "body.closes"),
      };
    }
    case "resolution": {
      const o = obj(v, "body", [...REG, "proposal", "basis", "ballots", "tally"]);
      const ballots = arr(o.ballots, "body.ballots", 100_000).map((b, i) =>
        hex64(b, `body.ballots[${String(i)}]`),
      );
      for (let i = 1; i < ballots.length; i++) {
        if ((ballots[i - 1] as string) >= (ballots[i] as string))
          throw new ParseError("body.ballots", "must be sorted and unique");
      }
      return {
        ...reg(o),
        type: "resolution",
        proposal: hex64(o.proposal, "body.proposal"),
        basis: oneOf(o.basis, "body.basis", ["deadline", "consent"] as const),
        ballots,
        tally: tally(o.tally, "body.tally"),
      };
    }
    case "milestone": {
      const o = obj(v, "body", [...REG, "lot", "milestone", "evidence"]);
      const lot = str(o.lot, "body.lot", 70, 1);
      if (!LOT_ID.test(lot)) throw new ParseError("body.lot", "expected <record id>:<index>");
      return {
        ...reg(o),
        type: "milestone",
        lot,
        milestone: str(o.milestone, "body.milestone", 32, 1),
        evidence: str(o.evidence, "body.evidence", 2000),
      };
    }
    case "rekey": {
      const o = obj(v, "body", [...REG, "from", "to"]);
      const from = address(o.from, "body.from");
      const to = address(o.to, "body.to");
      if (from === to) throw new ParseError("body.to", "must differ from the old address");
      return { ...reg(o), type: "rekey", from, to };
    }
    case "resign": {
      const o = obj(v, "body", [...REG, "address"]);
      return { ...reg(o), type: "resign", address: address(o.address, "body.address") };
    }
    case "ballot": {
      const o = obj(v, "body", ["cohold", "type", "venture", "proposal", "voter", "choice"]);
      const b: BallotBody = {
        cohold: 1,
        type: "ballot",
        venture: hex64(o.venture, "body.venture"),
        proposal: hex64(o.proposal, "body.proposal"),
        voter: address(o.voter, "body.voter"),
        choice: oneOf(o.choice, "body.choice", ["yes", "no", "abstain"] as const),
      };
      return b;
    }
    case "update": {
      const o = obj(v, "body", ["cohold", "type", "venture", "title", "text", "height"]);
      return {
        cohold: 1,
        type: "update",
        venture: hex64(o.venture, "body.venture"),
        title: str(o.title, "body.title", 200, 1),
        text: str(o.text, "body.text", 50_000, 1),
        height: height(o.height, "body.height"),
      };
    }
    case "checkpoint": {
      const o = obj(v, "body", ["cohold", "type", "venture", "prev", "height", "seen"]);
      const seen = arr(o.seen, "body.seen", 10_000).map((x, i) => {
        const at = `body.seen[${String(i)}]`;
        const m = SEEN.exec(str(x, at, 200, 1));
        if (!m) throw new ParseError(at, "expected <record id>:<address>");
        address(m[2] as string, at);
        return m[0];
      });
      for (let i = 1; i < seen.length; i++) {
        if ((seen[i - 1] as string) >= (seen[i] as string))
          throw new ParseError(`body.seen[${String(i)}]`, "must be sorted and listed once");
      }
      const b: CheckpointBody = {
        cohold: 1,
        type: "checkpoint",
        venture: hex64(o.venture, "body.venture"),
        prev: o.prev === null ? null : hex64(o.prev, "body.prev"),
        height: height(o.height, "body.height"),
        seen,
      };
      return b;
    }
    default:
      throw new ParseError("body.type", "unknown record type");
  }
}
