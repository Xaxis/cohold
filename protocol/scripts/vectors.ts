/**
 * Writes the protocol's test vectors into protocol/vectors/, one JSON file per topic.
 *
 * Deterministic: the kit's fixed keys, zero aux randomness for Schnorr signatures (P2WPKH signing
 * is deterministic by RFC 6979), one fixed signing time, and fixture block headers built here, so
 * two runs write the same bytes. Run from the repository root:
 *
 *   node protocol/scripts/vectors.ts
 *
 * protocol/test/vectors.test.ts re-checks every file against the implementation and regenerates
 * nothing, so a change in behaviour fails the tests until the vectors are deliberately rewritten.
 * Rewriting them is a protocol version change: see CLAUDE.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";
import { addressFromPrivateKey, canonicalSignature, signMessage } from "@orangecheck/bip322";
import { verifiedAnchor } from "@orangecheck/stamp-ots";
import {
  type AnchorCheck,
  type Bundle,
  checkSignature,
  type OtsAnchor,
  type StampEnvelope,
  signRecord,
  stampMessage,
  verifyBundle,
} from "../src/bundle.ts";
import { CanonicalError, canonicalJson, isCanonicalText } from "../src/canonical.ts";
import { defaultCharter, defaultVesting } from "../src/defaults.ts";
import { explain, redline } from "../src/explain.ts";
import { count, FoldError, fold, type SignedRecord, type VentureState } from "../src/fold.ts";
import { type LintContext, lint } from "../src/lint.ts";
import { address, ParseError, parseBody } from "../src/parse.ts";
import { recordId, recordText, signatureDigest } from "../src/records.ts";
import { stateRootOf, summarize } from "../src/root.ts";
import type {
  BallotBody,
  Charter,
  CheckpointBody,
  DecisionRule,
  FormationBody,
  Height,
  IssueBody,
  ProposalBody,
  RecordBody,
  RecordId,
  RekeyBody,
  ResignBody,
  ResolutionBody,
  Tally,
  UpdateBody,
  Vesting,
} from "../src/types.ts";
import {
  BLOCKS_PER_MONTH,
  BLOCKS_PER_WEEK,
  BLOCKS_PER_YEAR,
  type LotVestingFacts,
  nextVestingHeight,
  vestedAt,
} from "../src/vesting.ts";
import {
  ADA,
  asSigned,
  BEN,
  CY,
  DEE,
  EVE,
  formation,
  H0,
  issuance,
  type Key,
  key,
  SIGNED_AT,
  twoFounders,
} from "../test/kit.ts";

/** The publication witness in witness.json and records.json. */
const WIT = key("Witness", 9);

const OUT = new URL("../vectors/", import.meta.url);
const TERM = 2 * BLOCKS_PER_YEAR;

/** A P2WPKH key (RFC 6979 signatures), so the vectors cover both address types that can sign. */
const FAY_PRIV = (6).toString(16).padStart(64, "0");
const FAY_ADDRESS = addressFromPrivateKey(FAY_PRIV, "p2wpkh");
const FAY: Key = {
  name: "Fay",
  priv: FAY_PRIV,
  address: FAY_ADDRESS,
  signMessage: async (m) => signMessage(FAY_ADDRESS, m, FAY_PRIV),
};

/** Values JSON cannot carry, for the canonical-JSON cases that only a JavaScript caller can hit. */
export function jsValue(tag: string): unknown {
  switch (tag) {
    case "NaN":
      return Number.NaN;
    case "Infinity":
      return Number.POSITIVE_INFINITY;
    case "undefined":
      return undefined;
    case "object with an undefined field":
      return { a: undefined };
    case "array with undefined":
      return [undefined];
    case "bigint":
      return 1n;
    case "function":
      return () => 0;
    case "Date":
      return new Date(0);
    case "Map":
      return new Map([["a", 1]]);
    case "object with a null prototype": {
      const o = Object.create(null) as Record<string, number>;
      o.b = 1;
      o.a = 2;
      return o;
    }
    case "sparse array": {
      const a: unknown[] = [1];
      a[2] = 3;
      return a;
    }
    default:
      throw new Error(`unknown tag ${tag}`);
  }
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function write(name: string, cases: number, data: object): void {
  writeFileSync(
    new URL(`${name}.json`, OUT),
    `${JSON.stringify({ cohold_vectors: 1, file: name, ...data }, null, 2)}\n`,
  );
  console.log(`${name}.json: ${String(cases)}`);
}

// ---------------------------------------------------------------------------------------------
// canonical.json
// ---------------------------------------------------------------------------------------------

function canonicalCases() {
  const text: [string, string][] = [
    ["null", "null"],
    ["true", "true"],
    ["false", "false"],
    ["zero", "0"],
    ["negative zero", "-0"],
    ["an integer written with a fraction", "1.0"],
    ["an integer written with an exponent", "1e2"],
    ["a negative integer", "-42"],
    ["the largest safe integer", "9007199254740991"],
    ["the smallest safe integer", "-9007199254740991"],
    ["the first unsafe integer", "9007199254740992"],
    ["a fraction", "1.5"],
    ["a small fraction", "0.1"],
    ["an integer too large to be safe", "1e21"],
    ["a number that overflows to infinity", "1e400"],
    ["the empty string", '""'],
    ["escaped letters are written plainly", '"\\u0041\\u0062c"'],
    ["the short escapes", '"\\b\\f\\n\\r\\t\\"\\\\"'],
    ["other control characters", '"\\u0000\\u0007\\u001f"'],
    ["an escaped solidus is written plainly", '"\\/"'],
    ["the delete character is written plainly", '"\\u007f"'],
    ["non-ASCII is written as UTF-8", '"\\u00e9t\\u00e9"'],
    ["line and paragraph separators are written plainly", '"\\u2028\\u2029"'],
    ["a character outside the BMP", '"\\ud83d\\ude00"'],
    ["decomposed text is kept as is (parse.ts refuses it, canonical JSON does not)", '"e\\u0301"'],
    ["a lone high surrogate", '"\\ud800"'],
    ["a lone low surrogate", '"x\\udc00"'],
    ["the empty array", "[]"],
    ["arrays keep their order", "[3,1,2]"],
    ["the empty object", "{}"],
    ["keys are sorted", '{"b":1,"a":2}'],
    ["whitespace is removed", ' { "a" : [ 1 , { "c" : null , "b" : true } ] } '],
    ["a duplicate key: the parser keeps the last", '{"a":1,"a":2}'],
    [
      "keys sort by UTF-16 code units, not code points",
      '{"\\uff21":1,"\\ud83d\\ude00":2,"\\u20ac":3,"\\u00e9":4,"a":5,"":6,"B":7}',
    ],
    ["__proto__ is an ordinary key", '{"__proto__":1}'],
    ["a lone surrogate in a key is refused", '{"\\ud800":1}'],
    ["nested values", '{"z":{"y":[{"b":2,"a":1}]},"a":[[]]}'],
  ];
  const cases = text.map(([name, input]) => {
    const v: unknown = JSON.parse(input);
    try {
      const canonical = canonicalJson(v);
      return {
        name,
        input,
        canonical,
        error: null,
        input_is_canonical: isCanonicalText(input),
      };
    } catch (e) {
      if (!(e instanceof CanonicalError)) throw e;
      return { name, input, canonical: null, error: e.message, input_is_canonical: false };
    }
  });
  const tags = [
    "NaN",
    "Infinity",
    "undefined",
    "object with an undefined field",
    "array with undefined",
    "bigint",
    "function",
    "Date",
    "Map",
    "object with a null prototype",
    "sparse array",
  ];
  const js = tags.map((value) => {
    try {
      return { value, canonical: canonicalJson(jsValue(value)), error: null };
    } catch (e) {
      if (!(e instanceof CanonicalError)) throw e;
      return { value, canonical: null, error: e.message };
    }
  });
  write("canonical", cases.length + js.length, {
    description:
      "Canonical JSON. `cases`: `input` is JSON text; parse it, then canonicalize. `canonical` is the expected text, or null when canonicalJson refuses with `error` (the CanonicalError message). `input_is_canonical` says whether the input text is already canonical (isCanonicalText). `js_only`: values JSON cannot express, named by `value`; only a JavaScript caller can pass them.",
    cases,
    js_only: js,
  });
}

// ---------------------------------------------------------------------------------------------
// The small venture used by records.json, stamps.json and venture.json
// ---------------------------------------------------------------------------------------------

const LAUNCH = {
  id: "launch",
  title: "Public launch",
  shares: 1_000_000,
  resolver: { by: "signature" as const, address: DEE.address },
  deadline: H0 + TERM,
};

function ventureBodies() {
  const F: FormationBody = formation(
    [ADA, BEN],
    [
      issuance(ADA, 6_000_000, defaultVesting(H0)),
      issuance(BEN, 4_000_000, { ...defaultVesting(H0), milestones: [LAUNCH] }),
      issuance(CY, 1_000_000),
    ],
  );
  const v = recordId(F);
  const grant = [issuance(EVE, 500_000, defaultVesting(H0 + 1000))];
  const P1: ProposalBody = {
    cohold: 1,
    type: "proposal",
    venture: v,
    prev: v,
    height: H0 + 10,
    decision: "issue",
    title: "Hire Eve",
    text: "Grant Eve 500,000 common shares on the standard four-year schedule.",
    action: { type: "issue", issuances: grant },
    closes: H0 + 1100,
  };
  const p1 = recordId(P1);
  const ballot = (voter: Key, choice: BallotBody["choice"]): BallotBody => ({
    cohold: 1,
    type: "ballot",
    venture: v,
    proposal: p1,
    voter: voter.address,
    choice,
  });
  const B1 = ballot(ADA, "yes");
  const B2 = ballot(BEN, "no");
  const B3 = ballot(CY, "yes");
  const B4 = ballot(CY, "no");
  const B5 = ballot(DEE, "yes");
  const R1: ResolutionBody = {
    cohold: 1,
    type: "resolution",
    venture: v,
    prev: p1,
    height: H0 + 1101,
    proposal: p1,
    basis: "deadline",
    ballots: [recordId(B1), recordId(B2), recordId(B3)].sort(),
    tally: { yes: 7_000_000, no: 4_000_000, abstain: 0, total: 11_000_000, passed: true },
  };
  const r1 = recordId(R1);
  const I1: RecordBody = {
    cohold: 1,
    type: "issue",
    venture: v,
    prev: r1,
    height: H0 + 1103,
    authority: r1,
    issuances: grant,
  };
  const U1: RecordBody = {
    cohold: 1,
    type: "update",
    venture: v,
    title: "First month",
    text: "We shipped the private beta and hired Eve.",
    height: H0 + 4380,
  };
  const M1: RecordBody = {
    cohold: 1,
    type: "milestone",
    venture: v,
    prev: recordId(I1),
    height: H0 + 5000,
    lot: `${v}:1`,
    milestone: "launch",
    evidence: "Launched to the public at block 905000.",
  };
  const RS: RecordBody = {
    cohold: 1,
    type: "resign",
    venture: v,
    prev: recordId(M1),
    height: H0 + 70_000,
    address: BEN.address,
  };
  const P2: ProposalBody = {
    cohold: 1,
    type: "proposal",
    venture: v,
    prev: recordId(RS),
    height: H0 + 80_000,
    decision: "general",
    title: "Open a second office",
    text: "",
    action: null,
    closes: H0 + 81_100,
  };
  return { F, v, P1, B1, B2, B3, B4, B5, R1, I1, U1, M1, RS, P2 };
}

// ---------------------------------------------------------------------------------------------
// records.json
// ---------------------------------------------------------------------------------------------

function recordBodies(): { name: string; body: RecordBody }[] {
  const b = ventureBodies();
  const v = b.v;
  const amended = defaultCharter();
  amended.version = 2;
  amended.founders.term_blocks = 3 * BLOCKS_PER_YEAR;
  const prop = (decision: ProposalBody["decision"], action: ProposalBody["action"]) =>
    ({
      cohold: 1,
      type: "proposal",
      venture: v,
      prev: v,
      height: H0 + 20,
      decision,
      title: `A ${decision} proposal`,
      text: "Why this is a good idea.",
      action,
      closes: H0 + 20 + BLOCKS_PER_WEEK,
    }) satisfies ProposalBody;
  return [
    { name: "formation", body: b.F },
    { name: "issue authorized by a resolution", body: b.I1 },
    {
      name: "issue authorized by the founders",
      body: {
        cohold: 1,
        type: "issue",
        venture: v,
        prev: v,
        height: H0 + 5,
        authority: "founders",
        issuances: [issuance(CY, 250_000)],
      },
    },
    { name: "proposal with an issue action", body: b.P1 },
    { name: "proposal with no action", body: b.P2 },
    { name: "proposal to amend", body: prop("amend", { type: "amend", charter: amended }) },
    {
      name: "proposal to remove a founder",
      body: prop("founder_remove", { type: "remove_founder", address: BEN.address }),
    },
    {
      name: "proposal to remove a founder for cause",
      body: prop("founder_remove_cause", { type: "remove_founder", address: BEN.address }),
    },
    {
      name: "proposal to appoint a founder",
      body: prop("founder_appoint", {
        type: "appoint_founder",
        founder: { address: CY.address, name: "Cy", role: "CTO" },
      }),
    },
    {
      name: "proposal to renew a founder",
      body: prop("founder_renew", { type: "renew_founder", address: ADA.address, term: 2 }),
    },
    {
      name: "proposal to agree a milestone",
      body: prop("milestone", { type: "milestone", lot: `${v}:1`, milestone: "launch" }),
    },
    {
      name: "proposal to spend",
      body: prop("spend", {
        type: "spend",
        sats: 25_000_000,
        to: "bc1q treasury payout to the landlord",
        purpose: "A year of office rent.",
      }),
    },
    { name: "ballot", body: b.B1 },
    { name: "resolution", body: b.R1 },
    {
      name: "consent resolution",
      body: { ...b.R1, basis: "consent", ballots: [recordId(b.B1)].sort() },
    },
    { name: "milestone", body: b.M1 },
    {
      name: "rekey",
      body: {
        cohold: 1,
        type: "rekey",
        venture: v,
        prev: v,
        height: H0 + 30,
        from: CY.address,
        to: FAY.address,
      },
    },
    { name: "resign", body: b.RS },
    { name: "update", body: b.U1 },
    {
      name: "checkpoint",
      body: {
        cohold: 1,
        type: "checkpoint",
        venture: v,
        prev: null,
        height: H0 + 2,
        seen: [`${v}:${ADA.address}`, `${v}:${BEN.address}`].sort(),
      } satisfies CheckpointBody,
    },
  ];
}

function records() {
  const cases = recordBodies().map(({ name, body }) => {
    const parsed = parseBody(clone(body));
    if (canonicalJson(parsed) !== canonicalJson(body)) throw new Error(`${name}: parse changed it`);
    return { name, type: body.type, body, text: recordText(body), id: recordId(body) };
  });
  write("records", cases.length, {
    description:
      "One record of each type and each action. `text` is the record's bytes as UTF-8 text: its canonical JSON and one LF. `id` is the SHA-256 of those bytes, lowercase hex. Every `body` parses (parse.ts) to itself.",
    cases,
  });
}

// ---------------------------------------------------------------------------------------------
// parse.json
// ---------------------------------------------------------------------------------------------

const DROP = Symbol("drop");
type Path = (string | number)[];

function mutate(base: unknown, path: Path, value: unknown): unknown {
  const out = clone(base);
  let o = out as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) o = o[k] as Record<string | number, unknown>;
  const last = path[path.length - 1] as string | number;
  if (value === DROP) delete o[last];
  else o[last] = value;
  return out;
}

const P2WSH = "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3";
const TESTNET = "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx";
const P2PKH = "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2";
const P2SH = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";

function parseCases() {
  const bodies = new Map(recordBodies().map((r) => [r.name, r.body]));
  const get = (n: string) => bodies.get(n) as RecordBody;
  const F = get("formation");
  const vote = (t: number, q: number): DecisionRule => ({
    by: "vote",
    threshold_bp: t,
    quorum_bp: q,
    founder_consent: false,
  });
  const cls0 = (F as FormationBody).charter.classes[0];
  const m0 = LAUNCH;
  const doc = { legal_name: "Acme Labs, Inc.", registration: "", documents: [] };
  // [name, base record, path, value, the path the error must name]
  const list: [string, string, Path, unknown, string][] = [
    ["unsupported version", "formation", ["cohold"], 2, "body.cohold"],
    ["unknown record type", "formation", ["type"], "charter", "body.type"],
    ["unknown field", "formation", ["extra"], 1, "body.extra"],
    ["missing field", "formation", ["entity"], DROP, "body.entity"],
    [
      "nonce in uppercase",
      "formation",
      ["nonce"],
      "00112233445566778899AABBCCDDEEFF",
      "body.nonce",
    ],
    ["nonce too short", "formation", ["nonce"], "abc", "body.nonce"],
    ["empty name", "formation", ["name"], "", "body.name"],
    ["name too long", "formation", ["name"], "x".repeat(81), "body.name"],
    ["name not NFC", "formation", ["name"], "Cafe\u0301", "body.name"],
    ["name with a lone surrogate", "formation", ["name"], "Acme \ud800", "body.name"],
    ["height above the maximum", "formation", ["height"], 10_000_001, "body.height"],
    ["height with a fraction", "formation", ["height"], 900_000.5, "body.height"],
    ["height as a string", "formation", ["height"], "900000", "body.height"],
    ["no founders", "formation", ["founders"], [], "body.founders"],
    [
      "two founders on one address",
      "formation",
      ["founders", 1, "address"],
      ADA.address,
      "body.founders",
    ],
    ["P2WSH founder", "formation", ["founders", 0, "address"], P2WSH, "body.founders[0].address"],
    [
      "testnet founder",
      "formation",
      ["founders", 0, "address"],
      TESTNET,
      "body.founders[0].address",
    ],
    [
      "uppercase bech32 founder",
      "formation",
      ["founders", 0, "address"],
      ADA.address.toUpperCase(),
      "body.founders[0].address",
    ],
    [
      "jurisdiction too short",
      "formation",
      ["entity"],
      { ...doc, jurisdiction: "D", form: "c_corp" },
      "body.entity.jurisdiction",
    ],
    [
      "unknown entity form",
      "formation",
      ["entity"],
      { ...doc, jurisdiction: "US-DE", form: "corp" },
      "body.entity.form",
    ],
    [
      "document hash not hex",
      "formation",
      ["entity"],
      {
        ...doc,
        jurisdiction: "US-DE",
        form: "c_corp",
        documents: [{ title: "Bylaws", sha256: "XYZ" }],
      },
      "body.entity.documents[0].sha256",
    ],
    ["charter version 0", "formation", ["charter", "version"], 0, "body.charter.version"],
    ["no share classes", "formation", ["charter", "classes"], [], "body.charter.classes"],
    [
      "class id in capitals",
      "formation",
      ["charter", "classes", 0, "id"],
      "Common",
      "body.charter.classes[0].id",
    ],
    [
      "duplicate class id",
      "formation",
      ["charter", "classes"],
      [cls0, cls0],
      "body.charter.classes[1].id",
    ],
    [
      "too many votes per share",
      "formation",
      ["charter", "classes", 0, "votes_per_share"],
      1001,
      "body.charter.classes[0].votes_per_share",
    ],
    [
      "vested shares must survive removal",
      "formation",
      ["charter", "founders", "vested_shares_survive_removal"],
      false,
      "body.charter.founders.vested_shares_survive_removal",
    ],
    [
      "term shorter than a day",
      "formation",
      ["charter", "founders", "term_blocks"],
      143,
      "body.charter.founders.term_blocks",
    ],
    [
      "renewal window as long as a term",
      "formation",
      ["charter", "founders", "renewal_window_blocks"],
      TERM,
      "body.charter.founders.renewal_window_blocks",
    ],
    [
      "unknown on_leave",
      "formation",
      ["charter", "founders", "on_leave"],
      "forfeit_all",
      "body.charter.founders.on_leave",
    ],
    [
      "a vote with a zero threshold",
      "formation",
      ["charter", "decisions", "general"],
      vote(0, 0),
      "body.charter.decisions.general.threshold_bp",
    ],
    [
      "a vote that needs every vote and more",
      "formation",
      ["charter", "decisions", "general"],
      vote(10_000, 0),
      "body.charter.decisions.general.threshold_bp",
    ],
    [
      "a founders rule with vote fields",
      "formation",
      ["charter", "decisions", "general"],
      { by: "founders", threshold_bp: 5000 },
      "body.charter.decisions.general.threshold_bp",
    ],
    [
      "quorum above 10000",
      "formation",
      ["charter", "decisions", "general", "quorum_bp"],
      10_001,
      "body.charter.decisions.general.quorum_bp",
    ],
    [
      "a decision left out",
      "formation",
      ["charter", "decisions", "sale"],
      DROP,
      "body.charter.decisions.sale",
    ],
    [
      "a key registrar with no keys",
      "formation",
      ["charter", "registrar"],
      { by: "keys", addresses: [], threshold: 1 },
      "body.charter.registrar.addresses",
    ],
    [
      "a key registrar threshold above its keys",
      "formation",
      ["charter", "registrar"],
      { by: "keys", addresses: [DEE.address], threshold: 2 },
      "body.charter.registrar.threshold",
    ],
    [
      "a founders registrar threshold above 12",
      "formation",
      ["charter", "registrar"],
      { by: "founders", threshold: 13 },
      "body.charter.registrar.threshold",
    ],
    [
      'a founders registrar threshold that is neither a number nor "majority"',
      "formation",
      ["charter", "registrar"],
      { by: "founders", threshold: "half" },
      "body.charter.registrar.threshold",
    ],
    [
      'a key registrar threshold of "majority"',
      "formation",
      ["charter", "registrar"],
      { by: "keys", addresses: [DEE.address], threshold: "majority" },
      "body.charter.registrar.threshold",
    ],
    [
      "a treasury threshold with no signers",
      "formation",
      ["charter", "treasury", "threshold"],
      1,
      "body.charter.treasury.threshold",
    ],
    [
      "a duplicate treasury signer",
      "formation",
      ["charter", "treasury", "signers"],
      [DEE.address, DEE.address],
      "body.charter.treasury.signers",
    ],
    [
      "a spend limit above 21 million bitcoin",
      "formation",
      ["charter", "treasury", "spend_vote_above_sats"],
      2_100_000_000_000_001,
      "body.charter.treasury.spend_vote_above_sats",
    ],
    [
      "a voting period of zero",
      "formation",
      ["charter", "voting", "min_period_blocks"],
      0,
      "body.charter.voting.min_period_blocks",
    ],
    [
      "a clause with no title",
      "formation",
      ["charter", "clauses"],
      [{ title: "", text: "Something." }],
      "body.charter.clauses[0].title",
    ],
    [
      "an issuance of zero shares",
      "formation",
      ["issuances", 0, "shares"],
      0,
      "body.issuances[0].shares",
    ],
    [
      "an issuance above 10^12 shares",
      "formation",
      ["issuances", 0, "shares"],
      1_000_000_000_001,
      "body.issuances[0].shares",
    ],
    [
      "a register_ref that is not hex",
      "formation",
      ["issuances", 0, "register_ref"],
      "abc",
      "body.issuances[0].register_ref",
    ],
    [
      "a cliff longer than the schedule",
      "formation",
      ["issuances", 0, "vesting", "cliff_blocks"],
      300_000,
      "body.issuances[0].vesting.cliff_blocks",
    ],
    [
      "a step longer than the schedule",
      "formation",
      ["issuances", 0, "vesting", "period_blocks"],
      300_000,
      "body.issuances[0].vesting.period_blocks",
    ],
    [
      "a step of zero blocks",
      "formation",
      ["issuances", 0, "vesting", "period_blocks"],
      0,
      "body.issuances[0].vesting.period_blocks",
    ],
    [
      "a negative vesting start",
      "formation",
      ["issuances", 0, "vesting", "start"],
      -1,
      "body.issuances[0].vesting.start",
    ],
    [
      "milestones holding more than the lot",
      "formation",
      ["issuances", 1, "vesting", "milestones", 0, "shares"],
      5_000_000,
      "body.issuances[1].vesting.milestones",
    ],
    [
      "a duplicate milestone id",
      "formation",
      ["issuances", 1, "vesting", "milestones"],
      [
        { ...m0, shares: 1 },
        { ...m0, shares: 1 },
      ],
      "body.issuances[1].vesting.milestones",
    ],
    [
      "a milestone id with punctuation",
      "formation",
      ["issuances", 1, "vesting", "milestones", 0, "id"],
      "Launch!",
      "body.issuances[1].vesting.milestones[0].id",
    ],
    [
      "a milestone resolver of an unknown kind",
      "formation",
      ["issuances", 1, "vesting", "milestones", 0, "resolver"],
      { by: "oracle", address: DEE.address },
      "body.issuances[1].vesting.milestones[0].resolver.by",
    ],
    [
      "an issue authority that is neither founders nor a record id",
      "issue authorized by a resolution",
      ["authority"],
      "council",
      "body.authority",
    ],
    [
      "an issue of nothing",
      "issue authorized by a resolution",
      ["issuances"],
      [],
      "body.issuances",
    ],
    [
      "a prev that is not 64 hex",
      "issue authorized by a resolution",
      ["prev"],
      "0".repeat(63),
      "body.prev",
    ],
    ["an unknown decision", "proposal with no action", ["decision"], "veto", "body.decision"],
    [
      "an unknown action",
      "proposal with no action",
      ["action"],
      { type: "burn" },
      "body.action.type",
    ],
    ["a proposal with no title", "proposal with no action", ["title"], "", "body.title"],
    [
      "a proposal text too long",
      "proposal with no action",
      ["text"],
      "x".repeat(20_001),
      "body.text",
    ],
    ["a negative close", "proposal with no action", ["closes"], -1, "body.closes"],
    ["spending zero sats", "proposal to spend", ["action", "sats"], 0, "body.action.sats"],
    [
      "renewing for term 0",
      "proposal to renew a founder",
      ["action", "term"],
      0,
      "body.action.term",
    ],
    [
      "a milestone action with a malformed lot",
      "proposal to agree a milestone",
      ["action", "lot"],
      "abc:1",
      "body.action.lot",
    ],
    [
      "an amendment with an invalid charter",
      "proposal to amend",
      ["action", "charter", "version"],
      0,
      "body.action.charter.version",
    ],
    [
      "resolution ballots out of order",
      "resolution",
      ["ballots"],
      ["b".repeat(64), "a".repeat(64)],
      "body.ballots",
    ],
    [
      "resolution ballots repeated",
      "resolution",
      ["ballots"],
      ["a".repeat(64), "a".repeat(64)],
      "body.ballots",
    ],
    ["an unknown basis", "resolution", ["basis"], "majority", "body.basis"],
    ["a negative tally", "resolution", ["tally", "yes"], -1, "body.tally.yes"],
    ["a tally passed as text", "resolution", ["tally", "passed"], "yes", "body.tally.passed"],
    ["a milestone lot with no index", "milestone", ["lot"], `${"f".repeat(64)}:`, "body.lot"],
    ["milestone evidence too long", "milestone", ["evidence"], "x".repeat(2001), "body.evidence"],
    ["a rekey to the same address", "rekey", ["to"], CY.address, "body.to"],
    ["a resign for a non-address", "resign", ["address"], "Ben", "body.address"],
    ["an unknown ballot choice", "ballot", ["choice"], "maybe", "body.choice"],
    ["a ballot with a height", "ballot", ["height"], H0, "body.height"],
    ["an empty update", "update", ["text"], "", "body.text"],
    ["an update title too long", "update", ["title"], "x".repeat(201), "body.title"],
  ];
  const cases = list.map(([name, base, path, value, want]) => {
    const body = mutate(get(base), path, value);
    const change = value === DROP ? { drop: true } : { drop: false, value };
    try {
      parseBody(clone(body));
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      if (e.path !== want) throw new Error(`${name}: error at ${e.path}, wanted ${want}`);
      return { name, base, path, ...change, error_path: e.path, error: e.message };
    }
    throw new Error(`${name}: parsed`);
  });
  const addrs: [string, unknown][] = [
    ["P2TR", ADA.address],
    ["P2WPKH", FAY.address],
    ["P2PKH", P2PKH],
    ["P2SH (P2SH-P2WPKH signs)", P2SH],
    ["P2WSH", P2WSH],
    ["testnet bech32", TESTNET],
    ["uppercase bech32", ADA.address.toUpperCase()],
    ["witness version 2", "bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs"],
    ["empty", ""],
    ["not a string", 42],
  ];
  const addresses = addrs.map(([name, v]) => {
    try {
      address(v, "address");
      return { name, address: v, accepted: true, error: null };
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      return { name, address: v, accepted: false, error: e.message };
    }
  });
  write("parse", cases.length + addresses.length, {
    description:
      "Bodies parse.ts refuses. Each case takes the body of the records.json case named `base` and changes one thing: at `path` (object keys and array indexes) it sets `value`, or deletes the field when `drop` is true. parseBody must then throw a ParseError whose `path` is `error_path` and whose message is `error`. `addresses`: what the address check accepts (mainnet P2TR, P2WPKH, P2SH, P2PKH; bech32 in lowercase only).",
    cases,
    addresses,
  });
}

// ---------------------------------------------------------------------------------------------
// stamps.json
// ---------------------------------------------------------------------------------------------

async function stamps() {
  const keys = [ADA, BEN, CY, DEE, EVE, FAY].map((k) => ({
    name: k.name,
    priv: k.priv,
    type: k === FAY ? "p2wpkh" : "p2tr",
    address: k.address,
  }));
  const { body } = twoFounders();
  const b = ventureBodies();
  const ballot: BallotBody = { ...b.B1, voter: FAY.address };
  const sign = async (rec: RecordBody, k: Key) => {
    const envelope = await signRecord(rec, k, SIGNED_AT);
    const c = await checkSignature(rec, envelope);
    if (!c.ok) throw new Error(c.reason);
    const shown = stampMessage(rec, k.address, SIGNED_AT);
    return {
      signer: k.name,
      address: k.address,
      signed_at: SIGNED_AT,
      message: shown.message,
      stamp_id: shown.id,
      envelope,
      canonical_sig: canonicalSignature(envelope.sig.value),
      digest: c.sig.digest,
    };
  };
  const first = await sign(body, ADA);
  const second = await sign(body, BEN);
  const signatures = [first, second];
  const p2wpkh = await sign(ballot, FAY);

  const value = first.envelope.sig.value;
  const urlSafe = value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const encodings = [
    { name: "as signed", value },
    { name: "with the BIP-322 smp prefix", value: `smp${value}` },
    { name: "URL-safe base64 without padding", value: urlSafe },
  ].map((x) => {
    const canonical = canonicalSignature(x.value) as string;
    return { ...x, canonical, digest: signatureDigest(first.stamp_id, canonical) };
  });

  const env = first.envelope;
  // Same length, different bytes: only the hash can catch it.
  const tampered = { ...body, name: "Acme Labz" };
  // A stamp whose signed message states a length one byte too long, but the right hash.
  const long = recordText(body).length + 1;
  const longId = bytesToHex(
    sha256(
      new TextEncoder().encode(
        stampMessage(body, ADA.address, SIGNED_AT).message.replace(
          /content_length: \d+/,
          `content_length: ${String(long)}`,
        ),
      ),
    ),
  );
  const testnetPriv = (7).toString(16).padStart(64, "0");
  const testnet = addressFromPrivateKey(testnetPriv, "p2tr", "testnet");
  const testnetEnv = await signRecord(
    body,
    {
      address: testnet,
      signMessage: async (m) =>
        signMessage(testnet, m, testnetPriv, { auxRand: new Uint8Array(32) }),
    },
    SIGNED_AT,
  );
  const refusals = [
    { name: "the body changed after signing", body: tampered, envelope: env },
    {
      name: "not stamped as a Cohold record",
      body,
      envelope: { ...env, content: { ...env.content, mime: "application/json" } },
    },
    {
      name: "the signer relabelled",
      body,
      envelope: {
        ...env,
        signer: { ...env.signer, address: CY.address },
        sig: { ...env.sig, pubkey: CY.address },
      },
    },
    {
      name: "another stamp's signature",
      body,
      envelope: {
        ...env,
        sig: { ...env.sig, value: second.envelope.sig.value },
      },
    },
    { name: "an unknown envelope version", body, envelope: { ...env, v: 2 } },
    {
      name: "the stated content length is not the record's",
      body,
      envelope: {
        ...env,
        id: longId,
        content: { ...env.content, length: long },
        sig: { ...env.sig, value: await ADA.signMessage(longId) },
      },
    },
    { name: "a testnet signer", body, envelope: testnetEnv },
    {
      name: "signed_at not in the one allowed form",
      body,
      envelope: { ...env, signed_at: "2026-12-01 00:00:00" },
    },
  ].map(async (r) => {
    const c = await checkSignature(r.body, r.envelope as StampEnvelope);
    if (c.ok) throw new Error(`${r.name}: verified`);
    return { ...r, reason: c.reason };
  });

  const out = {
    description:
      'Signatures. Each signature is an OC Stamp v1 envelope over a record\'s bytes (mime application/vnd.cohold.record+json), signed with BIP-322 by the key in `keys` (test keys: never use them for anything else). P2TR signatures use 32 zero bytes of aux randomness and P2WPKH signatures are RFC 6979, so re-signing reproduces `envelope` exactly. `message` is the OC Stamp canonical message and `stamp_id` its SHA-256. `digest` = sha256("cohold-sig:v1\\n" + stamp_id + "\\n" + canonical_sig): what an OpenTimestamps proof anchors. `encodings` are other spellings of the first signature: each verifies and has the same canonical form and digest. `refusals` fail checkSignature with `reason`.',
    keys,
    record: { body, text: recordText(body), id: recordId(body) },
    signatures,
    p2wpkh: { record: { body: ballot, text: recordText(ballot), id: recordId(ballot) }, ...p2wpkh },
    encodings,
    refusals: await Promise.all(refusals),
  };
  write("stamps", signatures.length + 1 + encodings.length + out.refusals.length, out);
}

// ---------------------------------------------------------------------------------------------
// vesting.json
// ---------------------------------------------------------------------------------------------

function vestingCases() {
  const sched = (
    start: number,
    cliff: number,
    duration: number,
    period: number,
    milestones: Vesting["milestones"] = [],
  ): Vesting => ({
    start,
    cliff_blocks: cliff,
    duration_blocks: duration,
    period_blocks: period,
    milestones,
  });
  const ms = (id: string, shares: number, deadline: Height | null) => ({
    id,
    title: id,
    shares,
    resolver: { by: "vote" as const },
    deadline,
  });
  const std = defaultVesting(H0);
  type Facts = Omit<LotVestingFacts, "resolved"> & { resolved: Record<string, Height> };
  const base = (shares: number, vesting: Vesting | null): Facts => ({
    shares,
    vesting,
    resolved: {},
    stop: null,
    accelerate_bp: 0,
    cancel_at_stop: false,
  });
  const list: [string, Facts, Height[]][] = [
    ["fully vested on issue", base(1000, null), [0, H0]],
    [
      "four years, one-year cliff, monthly steps",
      base(4_800_000, std),
      [
        H0 - 1,
        H0,
        H0 + BLOCKS_PER_YEAR - 1,
        H0 + BLOCKS_PER_YEAR,
        H0 + BLOCKS_PER_YEAR + BLOCKS_PER_MONTH - 1,
        H0 + BLOCKS_PER_YEAR + BLOCKS_PER_MONTH,
        H0 + 4 * BLOCKS_PER_YEAR - 1,
        H0 + 4 * BLOCKS_PER_YEAR,
        H0 + 5 * BLOCKS_PER_YEAR,
      ],
    ],
    [
      "a cliff that is not a whole number of steps",
      base(1000, sched(1000, 100, 300, 30)),
      [1099, 1100, 1119, 1120, 1299, 1300],
    ],
    ["a schedule of zero length vests at its start", base(500, sched(2000, 0, 0, 1)), [1999, 2000]],
    ["integer division rounds down", base(7, sched(0, 0, 3, 1)), [0, 1, 2, 3]],
    [
      "products past 2^53 need BigInt",
      base(1_000_000_000_000, sched(0, 0, 10_000_000, 1)),
      [1, 9_999_999, 10_000_000],
    ],
    [
      "milestones: in time, open, forfeited, and resolved too late",
      {
        ...base(
          1000,
          sched(0, 0, 100, 10, [
            ms("a", 200, 500),
            ms("b", 300, 400),
            ms("c", 100, null),
            ms("d", 100, 450),
          ]),
        ),
        resolved: { a: 300, d: 460 },
      },
      [0, 50, 300, 400, 401, 460, 1000],
    ],
    [
      "a lapse: what is unvested at the stop is cancelled",
      { ...base(4_800_000, std), stop: H0 + 80_000, cancel_at_stop: true },
      [H0 + 79_999, H0 + 80_000, H0 + 300_000],
    ],
    [
      "removal without cause: 25% of the unvested time shares vest, the rest is cancelled",
      { ...base(4_800_000, std), stop: H0 + 80_000, cancel_at_stop: true, accelerate_bp: 2500 },
      [H0 + 79_999, H0 + 80_000, H0 + 300_000],
    ],
    [
      "removal before the cliff still accelerates",
      { ...base(4_800_000, std), stop: H0 + 10_000, cancel_at_stop: true, accelerate_bp: 2500 },
      [H0 + 9_999, H0 + 10_000, H0 + 60_000],
    ],
    [
      "keep_vesting: acceleration at the stop, then the schedule continues",
      { ...base(4_800_000, std), stop: H0 + 80_000, cancel_at_stop: false, accelerate_bp: 2500 },
      [H0 + 80_000, H0 + 100_000, H0 + 4 * BLOCKS_PER_YEAR],
    ],
    [
      "a milestone resolved after the stop is cancelled",
      {
        ...base(1000, sched(0, 0, 100, 10, [ms("m", 500, null)])),
        resolved: { m: 70 },
        stop: 50,
        cancel_at_stop: true,
      },
      [49, 50, 70, 100],
    ],
    [
      "a lot that vests only by milestone",
      base(100, sched(0, 0, 0, 1, [ms("m", 100, 10)])),
      [5, 10, 11],
    ],
  ];
  const cases = list.map(([name, facts, heights]) => {
    const f: LotVestingFacts = { ...facts, resolved: new Map(Object.entries(facts.resolved)) };
    return {
      name,
      facts,
      at: heights.map((h) => ({ height: h, ...vestedAt(f, h), next: nextVestingHeight(f, h) })),
    };
  });
  write(
    "vesting",
    cases.reduce((n, c) => n + c.at.length, 0),
    {
      description:
        "vestedAt and nextVestingHeight for one lot. `facts` is the lot: shares, vesting schedule (or null), milestones resolved (id to effective height), the stop height, the acceleration in basis points and whether the stop cancels what is unvested. Each entry of `at` gives the expected outstanding, vested, unvested, cancelled and forfeited counts at `height`, and `next`, the next height the vested count changes (null: never).",
      cases,
    },
  );
}

// ---------------------------------------------------------------------------------------------
// count.json
// ---------------------------------------------------------------------------------------------

function countCases() {
  const vote = (t: number, q: number, fc = false): DecisionRule => ({
    by: "vote",
    threshold_bp: t,
    quorum_bp: q,
    founder_consent: fc,
  });
  const A = ADA.address;
  const B = BEN.address;
  const C = CY.address;
  const D = DEE.address;
  type Ballot = { voter: string; choice: BallotBody["choice"] };
  const y = (voter: string): Ballot => ({ voter, choice: "yes" });
  const n = (voter: string): Ballot => ({ voter, choice: "no" });
  const ab = (voter: string): Ballot => ({ voter, choice: "abstain" });
  const w = { [A]: 6_000_000, [B]: 3_000_000, [C]: 1_000_000 };
  const big = 4_000_000_000_000_000;
  const list: [
    string,
    DecisionRule,
    Record<string, number>,
    number,
    string[],
    Ballot[],
    "deadline" | "consent",
  ][] = [
    ["a simple majority passes", vote(5000, 3334), w, 10_000_000, [], [y(A), n(B)], "deadline"],
    [
      "exactly the threshold fails: it must be more than",
      vote(5000, 0),
      { [A]: 5, [B]: 5 },
      10,
      [],
      [y(A), n(B)],
      "deadline",
    ],
    [
      "one more than the threshold passes",
      vote(5000, 0),
      { [A]: 6, [B]: 5 },
      11,
      [],
      [y(A), n(B)],
      "deadline",
    ],
    [
      "exactly the quorum is enough",
      vote(5000, 5000),
      { [A]: 5, [B]: 5 },
      10,
      [],
      [y(A)],
      "deadline",
    ],
    [
      "one short of the quorum fails",
      vote(5000, 5000),
      { [A]: 4, [B]: 6 },
      10,
      [],
      [y(A)],
      "deadline",
    ],
    [
      "abstentions count toward the quorum, not the threshold",
      vote(5000, 5000),
      w,
      10_000_000,
      [],
      [y(C), ab(B)],
      "deadline",
    ],
    ["no votes cast fails", vote(5000, 0), w, 10_000_000, [], [], "deadline"],
    [
      "only abstentions fail: yes must be more than zero",
      vote(5000, 0),
      w,
      10_000_000,
      [],
      [ab(A), ab(B)],
      "deadline",
    ],
    [
      "a threshold of 10000 can never pass",
      vote(10_000, 0),
      w,
      10_000_000,
      [],
      [y(A), y(B), y(C)],
      "deadline",
    ],
    [
      "a voter with no weight adds nothing",
      vote(5000, 0),
      w,
      10_000_000,
      [],
      [y(D), n(C)],
      "deadline",
    ],
    [
      "consent: yes is measured against all votes",
      vote(5000, 3334),
      w,
      10_000_000,
      [],
      [y(A)],
      "consent",
    ],
    [
      "consent: a majority of votes cast is not enough",
      vote(5000, 3334),
      w,
      10_000_000,
      [],
      [y(B), y(C)],
      "consent",
    ],
    [
      "consent: no votes are ignored",
      vote(5000, 3334),
      w,
      10_000_000,
      [],
      [y(A), n(B), n(C)],
      "consent",
    ],
    [
      "founder consent: every snapshot founder must vote yes",
      vote(5000, 0, true),
      w,
      10_000_000,
      [A, B],
      [y(A), n(B)],
      "deadline",
    ],
    ["founder consent given", vote(5000, 0, true), w, 10_000_000, [A, B], [y(A), y(B)], "deadline"],
    [
      "founder consent with no founders at the snapshot fails",
      vote(5000, 0, true),
      w,
      10_000_000,
      [],
      [y(A), y(B)],
      "deadline",
    ],
    [
      "by founders: every founder yes passes, whatever the weights",
      { by: "founders" },
      {},
      0,
      [A, B],
      [y(A), y(B)],
      "deadline",
    ],
    [
      "by founders: one founder missing fails",
      { by: "founders" },
      w,
      10_000_000,
      [A, B],
      [y(A), y(C)],
      "deadline",
    ],
    [
      "by founders: no founders at the snapshot fails",
      { by: "founders" },
      w,
      10_000_000,
      [],
      [y(A)],
      "consent",
    ],
    [
      "weights near 2^53: the comparison is exact",
      vote(5000, 0),
      { [A]: big + 1, [B]: big },
      2 * big + 1,
      [],
      [y(A), n(B)],
      "deadline",
    ],
  ];
  const cases = list.map(([name, rule, weights, total, founders, ballots, basis]) => ({
    name,
    rule,
    weights,
    total,
    founders,
    ballots,
    basis,
    expect: count(rule, weights, total, founders, ballots, basis),
  }));
  write("count", cases.length, {
    description:
      "count(rule, weights, total, founders, ballots, basis): the tally for one proposal over ballots already chosen (one per voter). `expect` is the Tally it returns.",
    cases,
  });
}

// ---------------------------------------------------------------------------------------------
// charter.json
// ---------------------------------------------------------------------------------------------

function charterCases() {
  const vote = (t: number, q: number, fc = false): DecisionRule => ({
    by: "vote",
    threshold_bp: t,
    quorum_bp: q,
    founder_consent: fc,
  });
  const varied = defaultCharter();
  varied.registrar = { by: "keys", addresses: [DEE.address, EVE.address], threshold: 2 };
  varied.classes = [
    {
      id: "common",
      name: "Common",
      authorized: 50_000_000,
      votes_per_share: 1,
      sunset: null,
      liquidation_rank: 1,
    },
    {
      id: "founder",
      name: "Founder",
      authorized: 10_000_000,
      votes_per_share: 10,
      sunset: { after_blocks: 5 * BLOCKS_PER_YEAR, then_votes_per_share: 1 },
      liquidation_rank: 1,
    },
    {
      id: "preferred",
      name: "Preferred",
      authorized: 20_000_000,
      votes_per_share: 0,
      sunset: null,
      liquidation_rank: 0,
    },
  ];
  varied.founders = {
    term_blocks: 3 * BLOCKS_PER_YEAR,
    renewal_window_blocks: 2 * BLOCKS_PER_MONTH,
    on_leave: "keep_vesting",
    accelerate_on_removal_without_cause_bp: 0,
    vested_shares_survive_removal: true,
  };
  varied.decisions.general = vote(5000, 0);
  varied.decisions.sale = vote(6667, 5000, true);
  varied.voting = { min_period_blocks: 2 * BLOCKS_PER_WEEK, unvested_votes: false };
  varied.protections = {
    preemptive_rights: true,
    report_every_blocks: BLOCKS_PER_MONTH,
    conflict_disclosure: false,
  };
  varied.treasury = {
    spend_vote_above_sats: 5_000_000,
    signers: [ADA.address, BEN.address, CY.address],
    threshold: 2,
    report_every_blocks: 0,
  };
  varied.transfers = { lockup_blocks: 0, rofr_blocks: 0, holders: "anyone" };
  varied.exits = { drag_along_bp: 0, tag_along: false };
  varied.clauses = [
    { title: "Confidentiality", text: "Owners keep the company's non-public information private." },
  ];

  const friendly = defaultCharter();
  friendly.registrar = { by: "founders", threshold: 1 };
  friendly.decisions.amend = { by: "founders" };
  friendly.decisions.founder_remove = { by: "founders" };
  friendly.decisions.founder_renew = { by: "founders" };
  friendly.decisions.issue = { by: "founders" };
  friendly.decisions.general = vote(4000, 2000);
  friendly.decisions.sale = vote(6666, 0);
  friendly.classes.push(
    {
      id: "b",
      name: "Class B",
      authorized: 1_000_000,
      votes_per_share: 10,
      sunset: null,
      liquidation_rank: 0,
    },
    {
      id: "reserve",
      name: "Reserve",
      authorized: 0,
      votes_per_share: 1,
      sunset: null,
      liquidation_rank: 0,
    },
  );
  friendly.founders.term_blocks = 6 * BLOCKS_PER_YEAR;
  friendly.founders.renewal_window_blocks = 500;
  friendly.voting.min_period_blocks = 100;
  friendly.protections.report_every_blocks = 0;
  friendly.protections.preemptive_rights = false;
  friendly.treasury = {
    spend_vote_above_sats: 0,
    signers: [ADA.address],
    threshold: 1,
    report_every_blocks: 0,
  };
  friendly.exits.drag_along_bp = 4000;

  const weak = defaultCharter();
  weak.registrar = { by: "founders", threshold: 2 };
  weak.decisions.amend = vote(5000, 5000);
  weak.decisions.founder_remove = vote(6666, 0, true);
  weak.decisions.founder_remove_cause = vote(7500, 3334);
  weak.decisions.dissolve = vote(7500, 0);
  weak.classes.push({
    id: "founder",
    name: "Founder",
    authorized: 5_000_000,
    votes_per_share: 10,
    sunset: { after_blocks: 11 * BLOCKS_PER_YEAR, then_votes_per_share: 1 },
    liquidation_rank: 0,
  });
  weak.treasury = {
    spend_vote_above_sats: 1_000_000,
    signers: [ADA.address, BEN.address, CY.address],
    threshold: 1,
    report_every_blocks: 0,
  };

  const ctx = (founderVotes: number, holders: number): LintContext => ({
    founderVotes,
    totalVotes: 10_000_000,
    founders: 2,
    holders,
  });
  const list: [string, Charter, LintContext | null][] = [
    ["the default charter", defaultCharter(), null],
    ["the default charter with a host witness", defaultCharter(WIT.address), null],
    [
      "the default charter, founders holding 80% among 5 holders",
      defaultCharter(),
      ctx(8_000_000, 5),
    ],
    [
      "the default charter, founders holding 30% among 5 holders",
      defaultCharter(),
      ctx(3_000_000, 5),
    ],
    ["the default charter, founders are the only holders", defaultCharter(), ctx(8_000_000, 2)],
    ["key registrar, three classes, a treasury, few protections", varied, null],
    ["a founder-friendly charter", friendly, null],
    ["an amendment rule weaker than what it guards", weak, null],
  ];
  const cases = list.map(([name, charter, context]) => ({
    name,
    charter,
    context,
    explain: explain(charter),
    lint: lint(charter, context ?? undefined),
  }));
  const codes = new Set(cases.flatMap((c) => c.lint.map((f) => f.code)));
  const all = [
    "amend_weaker",
    "amend_by_founders",
    "founders_judge_themselves",
    "removal_needs_consent",
    "self_renewal",
    "cause_harder",
    "minority_rule",
    "no_quorum",
    "supervote_forever",
    "supervote_long",
    "class_empty",
    "long_term",
    "short_window",
    "short_votes",
    "no_reports",
    "no_preemption",
    "single_signer",
    "any_signer",
    "founders_issue",
    "weak_drag",
    "entrenched",
    "founders_amend",
  ];
  const left = all.filter((c) => !codes.has(c));
  if (left.length) throw new Error(`lint codes not covered: ${left.join(", ")}`);

  const after = defaultCharter();
  after.version = 2;
  after.decisions.founder_remove = vote(5000, 5000);
  after.founders.term_blocks = 3 * BLOCKS_PER_YEAR;
  after.clauses = [{ title: "Office", text: "The company keeps an office in Lisbon." }];
  const redlines = [
    {
      name: "three changes and a new clause",
      before: defaultCharter(),
      after,
      expect: redline(defaultCharter(), after),
    },
  ];
  write("charter", cases.length + redlines.length, {
    description:
      "Charters in plain words. For each `charter` (it parses with parseCharter), `explain` is explain(charter) and `lint` is lint(charter, context), context null meaning none. Together the cases raise every lint code. `redlines`: redline(before, after).",
    cases,
    redlines,
  });
}

// ---------------------------------------------------------------------------------------------
// venture.json: a full bundle with real stamps and OpenTimestamps proofs
// ---------------------------------------------------------------------------------------------

/** A fixture block header: version, a zero previous hash, the Merkle root, time, bits, nonce. */
function fixtureHeader(height: Height, root: Uint8Array): Uint8Array {
  const h = new Uint8Array(80);
  const dv = new DataView(h.buffer);
  dv.setUint32(0, 0x20000000, true);
  h.set(root, 36);
  dv.setUint32(68, 1_700_000_000 + height, true);
  dv.setUint32(72, 0x1d00ffff, true);
  return h;
}

function varuint(n: number): number[] {
  const out: number[] = [];
  let x = n;
  do {
    let b = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) b |= 0x80;
    out.push(b);
  } while (x > 0);
  return out;
}

/**
 * A bare OpenTimestamps timestamp rooted at `digests[i]`: prepend the digests before it, append
 * the ones after, SHA-256, then a Bitcoin attestation at `height`. Every digest in the list walks
 * to the same message, the fixture header's Merkle root.
 */
function otsProof(digests: string[], i: number, height: Height): { proof: string; root: string } {
  const parts = digests.map((d) => hexToBytes(d));
  const before = concatBytes(...parts.slice(0, i));
  const after = concatBytes(...parts.slice(i + 1));
  const out: number[] = [];
  if (before.length) out.push(0xf1, ...varuint(before.length), ...before);
  if (after.length) out.push(0xf0, ...varuint(after.length), ...after);
  out.push(0x08);
  const payload = varuint(height);
  out.push(0x00, ...hexToBytes("0588960d73d71901"), ...varuint(payload.length), ...payload);
  return {
    proof: Buffer.from(Uint8Array.from(out)).toString("base64"),
    root: bytesToHex(sha256(concatBytes(...parts))),
  };
}

/**
 * The anchor check for venture.json. Fixture headers carry no proof of work (nobody can mine one
 * at mainnet difficulty for a test), so this is otsAnchorCheck without the work check: it still
 * walks the proof and matches each attestation against the header's Merkle root, with the same
 * notes. A live verifier uses otsAnchorCheck, which also refuses a header without real work.
 */
export function fixtureAnchorCheck(headers: Record<string, string>): AnchorCheck {
  const source = {
    getHeaderAt: async (h: number) => {
      const hex = headers[String(h)];
      return hex ? hexToBytes(hex) : null;
    },
  };
  return async (digest, anchor) => {
    const r = await verifiedAnchor(anchor.proof, digest, source);
    if (!r) return { height: null, note: "the proof reaches no Bitcoin block yet" };
    return {
      height: r.blockHeight,
      note: `anchored in block ${String(r.blockHeight)} (${r.blockHash})`,
    };
  };
}

/** The state, less what is already in the records (charter text, bodies, schedules). */
function project(s: VentureState) {
  return clone({
    head: s.head,
    formed: s.formed,
    at: s.at,
    provisional: s.provisional,
    charters: s.charters,
    classes: s.classes,
    totals: s.totals,
    holders: s.holders,
    lots: s.lots.map((l) => ({
      id: l.id,
      holder: l.holder,
      class: l.class,
      shares: l.shares,
      issued_by: l.issued_by,
      issued_at: l.issued_at,
      resolved: l.resolved,
      stop: l.stop,
      stop_reason: l.stop_reason,
      accelerate_bp: l.accelerate_bp,
      cancel_at_stop: l.cancel_at_stop,
      now: l.now,
    })),
    seats: s.seats,
    proposals: s.proposals.map((p) => ({
      id: p.id,
      proposer: p.proposer,
      opened: p.opened,
      closes: p.closes,
      weights: p.weights,
      total: p.total,
      founders: p.founders,
      ballots: p.ballots,
      tally: p.tally,
      status: p.status,
      resolution: p.resolution,
      passed: p.passed,
      enacted: p.enacted,
      issued: p.issued,
    })),
    updates: s.updates.map((u) => ({ id: u.id, author: u.author, anchored: u.anchored })),
    entries: s.entries,
    issues: s.issues,
  });
}

async function venture() {
  const b = ventureBodies();
  type Plan = Height | null | { unproven: Height };
  const planned: { name: string; body: RecordBody; signers: [Key, Plan][] }[] = [
    {
      name: "formation",
      body: b.F,
      signers: [
        [ADA, H0 + 2],
        [BEN, H0 + 2],
        [CY, H0 + 3],
      ],
    },
    {
      name: "proposal: hire Eve",
      body: b.P1,
      signers: [
        [ADA, H0 + 14],
        [BEN, H0 + 12],
      ],
    },
    { name: "ballot: Ada yes", body: b.B1, signers: [[ADA, H0 + 20]] },
    { name: "ballot: Ben no", body: b.B2, signers: [[BEN, H0 + 30]] },
    { name: "ballot: Cy yes", body: b.B3, signers: [[CY, H0 + 40]] },
    { name: "ballot: Cy no, later", body: b.B4, signers: [[CY, H0 + 50]] },
    { name: "ballot: Dee yes, no shares", body: b.B5, signers: [[DEE, H0 + 60]] },
    { name: "resolution", body: b.R1, signers: [[CY, H0 + 1102]] },
    {
      name: "issue to Eve",
      body: b.I1,
      signers: [
        [ADA, H0 + 1104],
        [BEN, H0 + 1105],
        [EVE, H0 + 1104],
      ],
    },
    { name: "update", body: b.U1, signers: [[ADA, H0 + 4385]] },
    { name: "milestone: launch", body: b.M1, signers: [[DEE, H0 + 5003]] },
    { name: "Ben resigns", body: b.RS, signers: [[BEN, H0 + 70_002]] },
    {
      name: "proposal: second office, not anchored yet",
      body: b.P2,
      signers: [[CY, { unproven: H0 + 80_005 }]],
    },
  ];
  const signedRecs: { body: RecordBody; stamps: StampEnvelope[] }[] = [];
  const atHeight = new Map<Height, string[]>();
  const unproven: [string, Height][] = [];
  for (const p of planned) {
    const stampsOf: StampEnvelope[] = [];
    for (const [k, plan] of p.signers) {
      const env = await signRecord(p.body, k, SIGNED_AT);
      const c = await checkSignature(p.body, env);
      if (!c.ok) throw new Error(c.reason);
      stampsOf.push(env);
      if (typeof plan === "number")
        atHeight.set(plan, [...(atHeight.get(plan) ?? []), c.sig.digest]);
      else if (plan) unproven.push([c.sig.digest, plan.unproven]);
    }
    signedRecs.push({ body: p.body, stamps: stampsOf });
  }
  const anchorList: [string, OtsAnchor][] = [];
  const headers: Record<string, string> = {};
  for (const [h, list] of [...atHeight].sort(([x], [y]) => x - y)) {
    const digests = [...list].sort();
    digests.forEach((d, i) => {
      const { proof, root } = otsProof(digests, i, h);
      anchorList.push([d, { proof, claimed_height: h }]);
      headers[String(h)] = bytesToHex(fixtureHeader(h, hexToBytes(root)));
    });
  }
  for (const [d, h] of unproven) {
    anchorList.push([d, { proof: otsProof([d], 0, h).proof, claimed_height: h }]);
  }
  anchorList.sort(([x], [y]) => (x < y ? -1 : 1));
  const bundle: Bundle = {
    cohold_bundle: 1,
    venture: b.v,
    written_at_height: H0 + 211_240,
    records: signedRecs,
    anchors: Object.fromEntries(anchorList),
  };
  const rep = await verifyBundle(clone(bundle), fixtureAnchorCheck(headers));
  if (rep.problems.length) throw new Error(JSON.stringify(rep.problems));
  const folds: [string, Height, boolean][] = [
    ["before the formation's last signature is anchored", H0 + 2, false],
    ["formed", H0 + 3, false],
    ["the vote's closing height: still open, running count", H0 + 1100, false],
    ["resolved and issued", H0 + 1105, false],
    ["the one-year cliff", H0 + BLOCKS_PER_YEAR, false],
    ["Ben has resigned", H0 + 70_002, false],
    ["confirmed: the last proposal waits for its anchor", H0 + 80_010, false],
    ["provisional: the last proposal counts from the height it declares", H0 + 80_010, true],
    ["the first founder term ends: Ada's seat lapses", H0 + TERM, false],
    ["every schedule has run", H0 + 211_240, false],
  ];
  const out = folds.map(([name, at, provisional]) => {
    const s = fold(rep.records, { at, provisional });
    // Every planned entry is meant to go through, so a protocol change that refuses one must
    // fail here rather than quietly change what the vector shows.
    const bad = s.entries.filter((e) => e.status === "rejected" || e.status === "orphaned");
    if (bad.length) throw new Error(`venture at ${String(at)}: ${JSON.stringify(bad)}`);
    return {
      name,
      at,
      provisional,
      root: stateRootOf(s),
      summary: summarize(s),
      state: project(s),
    };
  });
  write("venture", out.length, {
    description:
      "A small venture end to end. `bundle` is what a publisher serves: every record with its OC Stamp envelopes, and an OpenTimestamps proof per signature digest. The proofs are real but anchor to fixture block headers in `headers` (height to 80-byte header hex), not to Bitcoin: check anchors against those headers instead of a live chain. The fixture headers carry no proof of work, so check each one's Merkle root only; a live verifier must also check the work, and would refuse these headers. One proof points at a height with no header, so that signature stays unanchored. `verify` is what verifyBundle reports. Each entry of `folds` gives fold(records, {at, provisional}): the state root, the summary it hashes, and a projection of the state (holders, lots with vested counts, seats, proposals with ballots, register entries, issues).",
    planned: planned.map((p) => ({ name: p.name, type: p.body.type, id: recordId(p.body) })),
    bundle,
    headers,
    verify: { problems: rep.problems, signatures: rep.signatures },
    folds: out,
  });
}

// ---------------------------------------------------------------------------------------------
// refusals.json and seats.json: fold scenarios over asserted signatures
// ---------------------------------------------------------------------------------------------

interface Scenario {
  name: string;
  records: SignedRecord[];
  folds: [Height, boolean][];
  /** What the outcome must show; checked here so a scenario cannot silently stop proving its point. */
  want: RegExp;
}

function brief(s: VentureState) {
  return clone({
    head: s.head,
    entries: s.entries,
    issues: s.issues,
    holders: s.holders.map((h) => ({
      address: h.address,
      outstanding: h.outstanding,
      vested: h.vested,
      votes: h.votes,
    })),
    lots: s.lots.map((l) => ({
      id: l.id,
      holder: l.holder,
      stop: l.stop,
      stop_reason: l.stop_reason,
      accelerate_bp: l.accelerate_bp,
      cancel_at_stop: l.cancel_at_stop,
      now: l.now,
    })),
    seats: s.seats.map((x) => ({
      address: x.address,
      status: x.status,
      term: x.term,
      term_start: x.term_start,
      term_end: x.term_end,
      ended_at: x.ended_at,
    })),
    proposals: s.proposals.map((p) => ({
      id: p.id,
      status: p.status,
      opened: p.opened,
      closes: p.closes,
      passed: p.passed,
      enacted: p.enacted,
      tally: p.tally,
      ballots: p.ballots,
    })),
    updates: s.updates.map((u) => ({ id: u.id, author: u.author, anchored: u.anchored })),
    witness: s.witness,
  });
}

function runScenarios(file: string, description: string, list: Scenario[]): void {
  const bodies: Record<RecordId, RecordBody> = {};
  for (const sc of list) for (const r of sc.records) bodies[r.id] = r.body;
  const cases = list.map((sc) => {
    const folds = sc.folds.map(([at, provisional]) => {
      try {
        const s = fold(sc.records, { at, provisional });
        return { at, provisional, error: null, root: stateRootOf(s), state: brief(s) };
      } catch (e) {
        if (!(e instanceof FoldError)) throw e;
        return { at, provisional, error: e.message, root: null, state: null };
      }
    });
    if (!sc.want.test(JSON.stringify(folds))) throw new Error(`${sc.name}: no ${String(sc.want)}`);
    return {
      name: sc.name,
      records: sc.records.map((r) => ({ id: r.id, signatures: [...r.signatures] })),
      folds,
    };
  });
  write(
    file,
    cases.reduce((n, c) => n + c.folds.length, 0),
    { description, bodies, cases },
  );
}

const SCENARIO_FORMAT =
  "`bodies` maps record id to record body, shared by the cases. Each case lists its records in order, by id, each with its verified signatures given directly as [address, anchor height or null] pairs (what verifyBundle hands the fold), and one or more folds. A fold either throws FoldError with `error`, or yields the state root `root` and `state`: the register entries, issues, holders, lots, seats and proposals (with ballots).";

function prop(venture: RecordId, prev: RecordId, height: Height, patch: Partial<ProposalBody>) {
  return {
    cohold: 1,
    type: "proposal",
    venture,
    prev,
    height,
    decision: "general",
    title: "Adopt the roadmap",
    text: "",
    action: null,
    closes: height + BLOCKS_PER_WEEK,
    ...patch,
  } satisfies ProposalBody;
}

function ballotOf(
  venture: RecordId,
  p: RecordId,
  voter: Key,
  choice: BallotBody["choice"],
): BallotBody {
  return { cohold: 1, type: "ballot", venture, proposal: p, voter: voter.address, choice };
}

function res(
  venture: RecordId,
  prev: RecordId,
  height: Height,
  p: RecordId,
  ballots: RecordId[],
  tally: Tally,
  basis: ResolutionBody["basis"] = "deadline",
): ResolutionBody {
  const sorted = [...ballots].sort();
  return {
    cohold: 1,
    type: "resolution",
    venture,
    prev,
    height,
    proposal: p,
    basis,
    ballots: sorted,
    tally,
  };
}

const T = (yes: number, no: number, abstain: number, passed: boolean): Tally => ({
  yes,
  no,
  abstain,
  total: 10_000_000,
  passed,
});

function refusals() {
  const { rec, id } = twoFounders();
  const list: Scenario[] = [];
  const add = (
    name: string,
    records: SignedRecord[],
    at: Height,
    want: RegExp,
    provisional = false,
  ) => list.push({ name, records: [rec, ...records], folds: [[at, provisional]], want });

  {
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const late = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], H0 + 10 + BLOCKS_PER_WEEK + 1);
    add(
      "a ballot anchored after the close does not count",
      [p, late],
      H0 + 1100,
      /anchored after the vote closed/,
    );
    const early = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 100);
    const r = asSigned(
      res(id, p.id, H0 + 1019, p.id, [early.id, late.id], T(10_000_000, 0, 0, true)),
      [ADA],
      H0 + 1020,
    );
    add(
      "a deadline resolution that counts a late ballot is refused",
      [p, early, late, r],
      H0 + 1100,
      /counts 1 ballot\(s\) that do not count/,
    );
  }
  {
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const yes = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 100);
    const no = asSigned(ballotOf(id, p.id, BEN, "no"), [BEN], H0 + 101);
    const r = asSigned(
      res(id, p.id, H0 + 1019, p.id, [yes.id], T(6_000_000, 0, 0, true)),
      [ADA],
      H0 + 1020,
    );
    add(
      "a resolution that leaves out a valid ballot is refused",
      [p, yes, no, r],
      H0 + 1100,
      /leaves out 1 valid ballot/,
    );
    const wrong = asSigned(
      res(id, p.id, H0 + 1019, p.id, [yes.id, no.id], T(9_000_000, 1_000_000, 0, true)),
      [ADA],
      H0 + 1020,
    );
    add(
      "a resolution whose tally does not match is refused",
      [p, yes, no, wrong],
      H0 + 1100,
      /tally does not match the ballots/,
    );
    const early = asSigned(
      res(id, p.id, H0 + 500, p.id, [yes.id, no.id], T(6_000_000, 4_000_000, 0, true)),
      [ADA],
      H0 + 501,
    );
    add(
      "a deadline resolution before the close is refused",
      [p, yes, no, early],
      H0 + 600,
      /must come after the vote closes/,
    );
  }
  {
    const c = defaultCharter();
    c.decisions.issue = { by: "founders" };
    (c.classes[0] as Charter["classes"][number]).authorized = 10_500_000;
    const body = formation(
      [ADA, BEN],
      [issuance(ADA, 6_000_000, defaultVesting(H0)), issuance(BEN, 4_000_000, defaultVesting(H0))],
      c,
    );
    const f = asSigned(body, [ADA, BEN], H0 + 1);
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: f.id,
        prev: f.id,
        height: H0 + 5,
        authority: "founders",
        issuances: [issuance(CY, 600_000)],
      },
      [ADA, BEN, CY],
      H0 + 6,
    );
    list.push({
      name: "an issue beyond the authorized count is refused",
      records: [f, iss],
      folds: [[H0 + 10, false]],
      want: /more than the 10500000 authorized/,
    });
    const small = defaultCharter();
    (small.classes[0] as Charter["classes"][number]).authorized = 5_000_000;
    const over = asSigned(
      formation([ADA, BEN], [issuance(ADA, 3_000_000), issuance(BEN, 3_000_000)], small),
      [ADA, BEN],
      H0 + 1,
    );
    list.push({
      name: "a formation beyond the authorized count is refused",
      records: [over],
      folds: [[H0 + 10, false]],
      want: /the formation record is invalid/,
    });
  }
  {
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const yes = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], H0 + 20);
    const r = asSigned(
      res(id, p.id, H0 + 21, p.id, [yes.id], T(4_000_000, 0, 0, false), "consent"),
      [BEN],
      H0 + 22,
    );
    add(
      "a consent resolution the yes votes do not carry is refused",
      [p, yes, r],
      H0 + 30,
      /only valid once the yes votes carry it/,
    );
  }
  {
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const first = asSigned(ballotOf(id, p.id, BEN, "no"), [BEN], H0 + 30);
    const second = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], H0 + 40);
    const ada = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 20);
    const r = asSigned(
      res(id, p.id, H0 + 41, p.id, [ada.id, second.id], T(10_000_000, 0, 0, true), "consent"),
      [ADA],
      H0 + 42,
    );
    add(
      "a consent resolution must use each voter's earliest ballot",
      [p, first, second, ada, r],
      H0 + 50,
      /is not its voter's counting ballot/,
    );
    const forged = asSigned(ballotOf(id, p.id, BEN, "yes"), [ADA], H0 + 20);
    const dee = asSigned(ballotOf(id, p.id, DEE, "yes"), [DEE], H0 + 20);
    add(
      "ballots that do not count: not signed by the voter, or no votes",
      [p, forged, dee],
      H0 + 50,
      /not signed by the voter.*no votes at the snapshot|no votes at the snapshot.*not signed by the voter/,
    );
  }
  {
    const r = asSigned(res(id, id, H0 + 20, "a".repeat(64), [], T(0, 0, 0, false)), [ADA], H0 + 21);
    add(
      "a resolution for a proposal not in the register is refused",
      [r],
      H0 + 30,
      /no such proposal in the register/,
    );
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const yes = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 20);
    const r1 = asSigned(
      res(id, p.id, H0 + 21, p.id, [yes.id], T(6_000_000, 0, 0, true), "consent"),
      [ADA],
      H0 + 22,
    );
    const r2 = asSigned(
      res(id, r1.id, H0 + 23, p.id, [yes.id], T(6_000_000, 0, 0, true), "consent"),
      [ADA],
      H0 + 24,
    );
    add("a proposal cannot be resolved twice", [p, yes, r1, r2], H0 + 30, /already resolved/);
  }
  {
    const p = asSigned(prop(id, id, H0 + 50, {}), [ADA], H0 + 20);
    add(
      "an entry claiming a height after its own anchor is refused",
      [p],
      H0 + 100,
      /claims a height after the block that anchors it/,
    );
    const p1 = asSigned(prop(id, id, H0 + 50, {}), [ADA], H0 + 55);
    const p2 = asSigned(prop(id, p1.id, H0 + 40, { title: "Earlier" }), [ADA], H0 + 60);
    add(
      "an entry whose height is below the entry before it is refused",
      [p1, p2],
      H0 + 100,
      /its height is lower than the entry before it/,
    );
    const other = asSigned(prop("f".repeat(64), id, H0 + 10, {}), [ADA], H0 + 20);
    add("a record of another venture is set aside", [other], H0 + 30, /belongs to another venture/);
  }
  {
    const a = asSigned(prop(id, id, H0 + 10, { title: "A" }), [ADA], H0 + 20);
    const b = asSigned(prop(id, id, H0 + 10, { title: "B" }), [BEN], H0 + 15);
    add(
      "two entries on one head: the earlier completion wins",
      [a, b],
      H0 + 30,
      /another entry took this place/,
    );
    const c = asSigned(prop(id, id, H0 + 10, { title: "C" }), [ADA], H0 + 20);
    const d = asSigned(prop(id, id, H0 + 10, { title: "D" }), [BEN], H0 + 20);
    add(
      "two entries complete in one block: the lower id wins",
      [c, d],
      H0 + 30,
      /another entry took this place/,
    );
  }
  {
    const short = asSigned(prop(id, id, H0 + 10, { closes: H0 + 1010 }), [ADA], H0 + 12);
    add(
      "a vote shorter than the minimum period is refused",
      [short],
      H0 + 30,
      /must stay open at least 1008 blocks/,
    );
    const mism = asSigned(
      prop(id, id, H0 + 10, { action: { type: "remove_founder", address: BEN.address } }),
      [ADA],
      H0 + 12,
    );
    add("an action needs its matching decision", [mism], H0 + 30, /cannot be decided as general/);
    const bare = asSigned(prop(id, id, H0 + 10, { decision: "amend" }), [ADA], H0 + 12);
    add("an amend proposal needs an action", [bare], H0 + 30, /needs an action/);
    const next = defaultCharter();
    next.version = 3;
    const skip = asSigned(
      prop(id, id, H0 + 10, { decision: "amend", action: { type: "amend", charter: next } }),
      [ADA],
      H0 + 12,
    );
    add("an amendment must be the next charter version", [skip], H0 + 30, /must be version 2/);
    const late = asSigned(prop(id, id, H0 + 10, { closes: H0 + 1018 }), [ADA], H0 + 1018);
    add(
      "a proposal that takes effect at or after its own close is refused",
      [late],
      H0 + 1100,
      /took effect after its own vote closed/,
    );
  }
  {
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: id,
        height: H0 + 5,
        authority: "founders",
        issuances: [issuance(CY, 1000)],
      },
      [ADA, BEN, CY],
      H0 + 6,
    );
    add(
      "founders cannot issue directly when the charter needs a vote",
      [iss],
      H0 + 10,
      /needs a holder vote to issue shares/,
    );
    const grant = [issuance(CY, 500_000)];
    const p = asSigned(
      prop(id, id, H0 + 10, {
        decision: "issue",
        title: "Hire Cy",
        action: { type: "issue", issuances: grant },
      }),
      [ADA],
      H0 + 12,
    );
    const y1 = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 20);
    const y2 = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], H0 + 20);
    const r = asSigned(
      res(id, p.id, H0 + 21, p.id, [y1.id, y2.id], T(10_000_000, 0, 0, true), "consent"),
      [BEN],
      H0 + 22,
    );
    const unaccepted = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: r.id,
        height: H0 + 30,
        authority: r.id,
        issuances: grant,
      },
      [ADA, BEN],
      H0 + 31,
    );
    add(
      "an issue the recipient has not signed is refused",
      [p, y1, y2, r, unaccepted],
      H0 + 40,
      new RegExp(`not yet signed by ${CY.address}`),
    );
    const changed = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: r.id,
        height: H0 + 30,
        authority: r.id,
        issuances: [issuance(CY, 600_000)],
      },
      [ADA, BEN, CY],
      H0 + 31,
    );
    add(
      "an issue must be exactly what the resolution authorized",
      [p, y1, y2, r, changed],
      H0 + 40,
      /does not issue exactly what the resolution authorized/,
    );
  }
  {
    const cy = asSigned(
      { cohold: 1, type: "resign", venture: id, prev: id, height: H0 + 10, address: CY.address },
      [CY],
      H0 + 11,
    );
    add("only a seated founder can resign", [cy], H0 + 20, /that address holds no seat/);
  }
  {
    const v = { ...defaultVesting(H0), milestones: [{ ...LAUNCH, deadline: H0 + 100 }] };
    const body = formation(
      [ADA, BEN],
      [issuance(ADA, 6_000_000, defaultVesting(H0)), issuance(BEN, 4_000_000, v)],
    );
    const f = asSigned(body, [ADA, BEN], H0 + 1);
    const m = asSigned(
      {
        cohold: 1,
        type: "milestone",
        venture: f.id,
        prev: f.id,
        height: H0 + 150,
        lot: `${f.id}:1`,
        milestone: "launch",
        evidence: "",
      },
      [DEE],
      H0 + 151,
    );
    list.push({
      name: "a milestone after its deadline is refused",
      records: [f, m],
      folds: [[H0 + 200, false]],
      want: /the milestone's deadline has passed/,
    });
    const wrongSigner = asSigned(
      {
        cohold: 1,
        type: "milestone",
        venture: f.id,
        prev: f.id,
        height: H0 + 50,
        lot: `${f.id}:1`,
        milestone: "launch",
        evidence: "",
      },
      [BEN],
      H0 + 51,
    );
    list.push({
      name: "a milestone needs its named counterparty's signature",
      records: [f, wrongSigner],
      folds: [[H0 + 60, false]],
      want: /not yet signed by/,
    });
  }
  {
    const { body } = twoFounders();
    list.push({
      name: "a formation missing a founder's signature is refused",
      records: [asSigned(body, [ADA], H0 + 1)],
      folds: [[H0 + 10, false]],
      want: /the formation record is not signed by/,
    });
    list.push({
      name: "a formation anchored below its own height is refused",
      records: [asSigned(body, [ADA, BEN], H0 - 5)],
      folds: [[H0 + 10, false]],
      want: /claims a height after the block that anchors it/,
    });
    list.push({
      name: "before its anchor, the venture is not formed",
      records: [rec],
      folds: [[H0, false]],
      want: /"status":"later"/,
    });
    const pending = asSigned(prop(id, id, H0 + 10, {}), [ADA], null);
    list.push({
      name: "an unanchored signature: pending when confirmed, applied when provisional",
      records: [rec, pending],
      folds: [
        [H0 + 30, false],
        [H0 + 30, true],
      ],
      want: /waiting for a Bitcoin anchor.*"status":"applied","reason":null/,
    });
  }
  {
    // Declared at H0+10 with the shortest close it may claim (H0+1018), but only anchored at
    // H0+500: the vote stays open a full minimum period from there, to H0+1508.
    const p = asSigned(prop(id, id, H0 + 10, { closes: H0 + 1018 }), [ADA], H0 + 500);
    const yes = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 600);
    const no = asSigned(ballotOf(id, p.id, BEN, "no"), [BEN], H0 + 1300);
    const early = asSigned(
      res(id, p.id, H0 + 1100, p.id, [yes.id], T(6_000_000, 0, 0, true)),
      [ADA],
      H0 + 1101,
    );
    add(
      "a vote stays open the full minimum period from the block it took effect",
      [p, yes, no, early],
      H0 + 1200,
      /(?=.*"closes":901508)(?=.*must come after the vote closes)/,
    );
    const r = asSigned(
      res(id, p.id, H0 + 1509, p.id, [yes.id, no.id], T(6_000_000, 4_000_000, 0, true)),
      [ADA],
      H0 + 1510,
    );
    add(
      "a ballot after the claimed close but before the effective one counts",
      [p, yes, no, r],
      H0 + 1600,
      /"type":"resolution","effective":901510,"provisional":false,"status":"applied"/,
    );
  }
  {
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const late = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 1030);
    const r = asSigned(
      res(id, p.id, H0 + 1031, p.id, [late.id], T(6_000_000, 0, 0, true), "consent"),
      [ADA],
      H0 + 1032,
    );
    add(
      "a consent resolution cannot count a ballot anchored after the close",
      [p, late, r],
      H0 + 1100,
      /ballot [0-9a-f]{64} was anchored after the vote closed/,
    );
  }
  runScenarios("refusals", `Records the fold refuses, and why. ${SCENARIO_FORMAT}`, list);
}

function upd(venture: RecordId, title: string, height: Height): UpdateBody {
  return { cohold: 1, type: "update", venture, title, text: "Progress this quarter.", height };
}

function rekeyOf(venture: RecordId, prev: RecordId, height: Height, from: Key, to: Key) {
  return {
    cohold: 1,
    type: "rekey",
    venture,
    prev,
    height,
    from: from.address,
    to: to.address,
  } satisfies RekeyBody;
}

function seats() {
  const { rec, id } = twoFounders();
  const end = H0 + TERM;
  const list: Scenario[] = [];
  const removal = (
    decision: "founder_remove" | "founder_remove_cause",
    r0 = rec,
    v = id,
  ): SignedRecord[] => {
    const h = H0 + BLOCKS_PER_YEAR + 100;
    const pb = prop(v, v, h, {
      decision,
      title: "Replace Ben",
      action: { type: "remove_founder", address: BEN.address },
    });
    const p = asSigned(pb, [ADA], h + 1);
    const y = asSigned(ballotOf(v, p.id, ADA, "yes"), [ADA], h + 5);
    const ab = asSigned(ballotOf(v, p.id, BEN, "abstain"), [BEN], h + 6);
    const r = asSigned(
      res(v, p.id, pb.closes + 1, p.id, [y.id, ab.id], T(6_000_000, 0, 4_000_000, true)),
      [ADA],
      pb.closes + 2,
    );
    return [r0, p, y, ab, r];
  };
  const closes = H0 + BLOCKS_PER_YEAR + 100 + BLOCKS_PER_WEEK;
  list.push({
    name: "removal without cause: vesting stops with 25% acceleration",
    records: removal("founder_remove"),
    folds: [
      [closes + 10, false],
      [H0 + 5 * BLOCKS_PER_YEAR, false],
    ],
    want: /"stop_reason":"removed","accelerate_bp":2500/,
  });
  list.push({
    name: "removal for cause: vesting stops with no acceleration",
    records: removal("founder_remove_cause"),
    folds: [[closes + 10, false]],
    want: /"status":"removed"/,
  });
  const keep = defaultCharter();
  keep.founders.on_leave = "keep_vesting";
  const k = twoFounders(keep);
  list.push({
    name: "keep_vesting: a removed founder keeps vesting, accelerated",
    records: removal("founder_remove", k.rec, k.id),
    folds: [
      [closes + 10, false],
      [H0 + 5 * BLOCKS_PER_YEAR, false],
    ],
    want: /"status":"removed"/,
  });
  list.push({
    name: "a term lapses by itself and unvested shares are cancelled",
    records: [rec],
    folds: [
      [end - 1, false],
      [end, false],
    ],
    want: /"status":"lapsed"/,
  });
  {
    const pb = prop(id, id, end - 3000, {
      decision: "founder_renew",
      title: "Renew Ada",
      action: { type: "renew_founder", address: ADA.address, term: 2 },
    });
    const p = asSigned(pb, [BEN], end - 2999);
    const y1 = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], end - 2990);
    const y2 = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], end - 2990);
    const r = asSigned(
      res(id, p.id, end - 2980, p.id, [y1.id, y2.id], T(10_000_000, 0, 0, true), "consent"),
      [BEN],
      end - 2979,
    );
    list.push({
      name: "a renewal inside the window extends the term from its end",
      records: [rec, p, y1, y2, r],
      folds: [[end + 10, false]],
      want: /"term":2/,
    });
    const early = asSigned(
      prop(id, id, end - 5000, {
        decision: "founder_renew",
        title: "Renew Ada early",
        action: { type: "renew_founder", address: ADA.address, term: 2 },
      }),
      [BEN],
      end - 4999,
    );
    list.push({
      name: "a renewal before the window opens is refused",
      records: [rec, early],
      folds: [[end - 4000, false]],
      want: /the renewal window has not opened yet/,
    });
    const wrongTerm = asSigned(
      prop(id, id, end - 3000, {
        decision: "founder_renew",
        title: "Renew Ada for term 3",
        action: { type: "renew_founder", address: ADA.address, term: 3 },
      }),
      [BEN],
      end - 2999,
    );
    list.push({
      name: "a renewal must name the next term",
      records: [rec, wrongTerm],
      folds: [[end - 2000, false]],
      want: /the next term is term 2/,
    });
  }
  {
    const pb = prop(id, id, end - 1100, {
      decision: "founder_renew",
      title: "Renew Ada",
      action: { type: "renew_founder", address: ADA.address, term: 2 },
      closes: end,
    });
    const p = asSigned(pb, [BEN], end - 1099);
    const y1 = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], end - 900);
    const y2 = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], end - 900);
    const r = asSigned(
      res(id, p.id, end + 3, p.id, [y1.id, y2.id], T(10_000_000, 0, 0, true)),
      [BEN],
      end + 5,
    );
    // Anchored in the gap between the lapse and the renewal: not by a seated founder at end + 2,
    // but the late renewal reopens Ada's seat from where it ended, so it counts at end + 10.
    const gap = asSigned(upd(id, "Still here", end + 1), [ADA], end + 2);
    list.push({
      name: "a late renewal reinstates the seat from where it ended",
      records: [rec, p, y1, y2, r, gap],
      folds: [
        [end + 2, false],
        [end + 10, false],
      ],
      want: new RegExp(
        `(?=.*"status":"lapsed")(?=.*not signed by a founder seated at the time)(?=.*"status":"seated")(?=.*"author":"${ADA.address}")`,
      ),
    });
  }
  {
    const pb = prop(id, id, H0 + 10, {
      decision: "founder_appoint",
      title: "Appoint Cy",
      action: {
        type: "appoint_founder",
        founder: { address: CY.address, name: "Cy", role: "CTO" },
      },
    });
    const p = asSigned(pb, [ADA], H0 + 12);
    const y1 = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 20);
    const y2 = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], H0 + 20);
    const r = asSigned(
      res(id, p.id, H0 + 21, p.id, [y1.id, y2.id], T(10_000_000, 0, 0, true), "consent"),
      [BEN],
      H0 + 22,
    );
    list.push({
      name: "an appointment seats a founder for a full term from the resolution",
      records: [rec, p, y1, y2, r],
      folds: [[H0 + 30, false]],
      want: /"term_start":900022/,
    });
  }
  {
    const rk = asSigned(
      {
        cohold: 1,
        type: "rekey",
        venture: id,
        prev: id,
        height: H0 + 10,
        from: BEN.address,
        to: CY.address,
      },
      [ADA, BEN, CY],
      H0 + 11,
    );
    list.push({
      name: "a rekey moves holdings and the seat to the new address",
      records: [rec, rk],
      folds: [[H0 + 20, false]],
      want: /"type":"rekey","effective":900011/,
    });
    const rs = asSigned(
      {
        cohold: 1,
        type: "resign",
        venture: id,
        prev: id,
        height: H0 + 60_000,
        address: BEN.address,
      },
      [BEN],
      H0 + 60_001,
    );
    list.push({
      name: "a resignation stops vesting with no acceleration",
      records: [rec, rs],
      folds: [[H0 + 70_000, false]],
      want: /"status":"resigned"/,
    });
  }
  {
    // Ben moves to a new key, then owners vote to remove him under his old address: the vote
    // follows his seat to the new key, so moving does not dodge it.
    const rk = asSigned(rekeyOf(id, id, H0 + 10, BEN, CY), [ADA, BEN, CY], H0 + 11);
    const h = H0 + BLOCKS_PER_YEAR + 100;
    const pb = prop(id, rk.id, h, {
      decision: "founder_remove",
      title: "Replace Ben",
      action: { type: "remove_founder", address: BEN.address },
    });
    const p = asSigned(pb, [ADA], h + 1);
    const y = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], h + 5);
    const ab = asSigned(ballotOf(id, p.id, CY, "abstain"), [CY], h + 6);
    const r = asSigned(
      res(id, p.id, pb.closes + 1, p.id, [y.id, ab.id], T(6_000_000, 0, 4_000_000, true)),
      [ADA],
      pb.closes + 2,
    );
    list.push({
      name: "a removal vote follows the founder's seat to a new key",
      records: [rec, rk, p, y, ab, r],
      folds: [[pb.closes + 10, false]],
      want: new RegExp(`"address":"${CY.address}","status":"removed"`),
    });
  }
  {
    // Ada moves to a new key before her renewal; the renewal names her old address.
    const rk = asSigned(rekeyOf(id, id, H0 + 10, ADA, DEE), [ADA, BEN, DEE], H0 + 11);
    const pb = prop(id, rk.id, end - 3000, {
      decision: "founder_renew",
      title: "Renew Ada",
      action: { type: "renew_founder", address: ADA.address, term: 2 },
    });
    const p = asSigned(pb, [BEN], end - 2999);
    const y1 = asSigned(ballotOf(id, p.id, DEE, "yes"), [DEE], end - 2990);
    const y2 = asSigned(ballotOf(id, p.id, BEN, "yes"), [BEN], end - 2990);
    const r = asSigned(
      res(id, p.id, end - 2980, p.id, [y1.id, y2.id], T(10_000_000, 0, 0, true), "consent"),
      [BEN],
      end - 2979,
    );
    list.push({
      name: "a renewal follows the founder's seat to a new key",
      records: [rec, rk, p, y1, y2, r],
      folds: [[end + 10, false]],
      want: new RegExp(`"address":"${DEE.address}","status":"seated","term":2`),
    });
  }
  {
    // Three founders and the default registrar, a majority. For a rekey it is counted among the
    // other seated founders, so both of the other two must sign; the founder's own key never counts.
    const f = asSigned(
      formation(
        [ADA, BEN, CY],
        [issuance(ADA, 5_000_000), issuance(BEN, 3_000_000), issuance(CY, 2_000_000)],
      ),
      [ADA, BEN, CY],
      H0 + 1,
    );
    const alone = asSigned(rekeyOf(f.id, f.id, H0 + 10, CY, DEE), [CY, DEE], H0 + 11);
    const two = asSigned(rekeyOf(f.id, f.id, H0 + 12, CY, DEE), [ADA, CY, DEE], H0 + 13);
    const others = asSigned(rekeyOf(f.id, f.id, H0 + 14, CY, DEE), [ADA, BEN, CY, DEE], H0 + 15);
    list.push({
      name: "a rekey needs a majority of the other seated founders",
      records: [f, alone, two, others],
      folds: [[H0 + 20, false]],
      want: /(?=(.*no qualifying signature){2})(?=.*"type":"rekey","effective":900015,"provisional":false,"status":"applied")/,
    });
    const one = defaultCharter();
    one.registrar = { by: "founders", threshold: 1 };
    const k = twoFounders(one);
    const own = asSigned(rekeyOf(k.id, k.id, H0 + 10, BEN, CY), [BEN, CY], H0 + 11);
    const rk = asSigned(rekeyOf(k.id, k.id, H0 + 12, BEN, CY), [ADA, BEN, CY], H0 + 13);
    list.push({
      name: "a registrar threshold of 1 needs any one other seated founder for a rekey",
      records: [k.rec, own, rk],
      folds: [[H0 + 20, false]],
      want: /(?=.*no qualifying signature)(?=.*"type":"rekey","effective":900013,"provisional":false,"status":"applied")/,
    });
    // With nobody else seated, a lone founder signs for their own key change.
    const rs = asSigned(
      {
        cohold: 1,
        type: "resign",
        venture: k.id,
        prev: k.id,
        height: H0 + 10,
        address: BEN.address,
      },
      [BEN],
      H0 + 11,
    );
    const lone = asSigned(rekeyOf(k.id, rs.id, H0 + 12, ADA, DEE), [ADA, DEE], H0 + 13);
    list.push({
      name: "a lone seated founder signs for their own rekey",
      records: [k.rec, rs, lone],
      folds: [[H0 + 20, false]],
      want: /"type":"rekey","effective":900013,"provisional":false,"status":"applied"/,
    });
  }
  {
    // Updates count only when a signer held a seat at the update's time: its anchor, or in a
    // provisional fold, the height it declares until it has one.
    const rs = asSigned(
      { cohold: 1, type: "resign", venture: id, prev: id, height: H0 + 100, address: BEN.address },
      [BEN],
      H0 + 101,
    );
    const rk = asSigned(rekeyOf(id, rs.id, H0 + 300, ADA, DEE), [ADA, DEE], H0 + 301);
    const u = [
      asSigned(upd(id, "Ben, while seated", H0 + 50), [BEN], H0 + 50),
      asSigned(upd(id, "Ben, after resigning", H0 + 200), [BEN], H0 + 200),
      asSigned(upd(id, "Ada, old key", H0 + 250), [ADA], H0 + 250),
      asSigned(upd(id, "Ada, new key", H0 + 400), [DEE], H0 + 400),
      asSigned(upd(id, "Ada, old key after moving", H0 + 500), [ADA], H0 + 500),
      asSigned(upd(id, "Ada, new key, not anchored yet", H0 + 450), [DEE], null),
    ];
    list.push({
      name: "an update counts only if a signer held a seat at its time",
      records: [rec, rs, rk, ...u],
      folds: [
        [H0 + 600, false],
        [H0 + 600, true],
      ],
      want: new RegExp(
        `(?=.*not signed by a founder seated at the time)(?=.*"author":"${DEE.address}","anchored":null)`,
      ),
    });
  }
  runScenarios(
    "seats",
    `Founder seats over time: removal, lapse, renewal, appointment, rekey, resignation, the registrar threshold, and which updates count. ${SCENARIO_FORMAT}`,
    list,
  );
}

// ---------------------------------------------------------------------------------------------
// rules.json
// ---------------------------------------------------------------------------------------------

function resignOf(venture: RecordId, prev: RecordId, height: Height, k: Key): ResignBody {
  return { cohold: 1, type: "resign", venture, prev, height, address: k.address };
}

function rules() {
  const { rec, id } = twoFounders();
  const end = H0 + TERM;
  const list: Scenario[] = [];
  const one = (name: string, records: SignedRecord[], at: Height, want: RegExp) =>
    list.push({ name, records, folds: [[at, false]], want });
  const yesAll = (v: RecordId, p: RecordId, h: Height, keys: Key[] = [ADA, BEN]) =>
    keys.map((k) => asSigned(ballotOf(v, p, k, "yes"), [k], h));

  {
    // The register does not depend on the order records arrive in.
    const c = defaultCharter();
    c.decisions.issue = { by: "founders" };
    const f = twoFounders(c);
    const late = asSigned(prop(f.id, f.id, end + 10, {}), [ADA], end + 11);
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: f.id,
        prev: f.id,
        height: end - 100,
        authority: "founders",
        issuances: [issuance(CY, 1000)],
      } satisfies IssueBody,
      [ADA, BEN, CY],
      end - 99,
    );
    one(
      "candidates are judged in completion order, whatever order the records arrive in",
      [f.rec, late, iss],
      end + 20,
      /(?=.*"type":"issue","effective":\d+,"provisional":false,"status":"applied")(?=.*another entry took this place in the register first)/,
    );
    const unsigned = asSigned(prop(id, id, end + 10, {}), [], null);
    const rs = asSigned(resignOf(id, id, end - 100, BEN), [BEN], end - 99);
    one(
      "an entry without the signatures it needs has no effect, lapses included",
      [rec, unsigned, rs],
      end + 20,
      /(?=.*no qualifying signature)(?=.*"type":"resign","effective":\d+,"provisional":false,"status":"applied")/,
    );
    const cy = asSigned(resignOf(id, id, H0 + 10, CY), [CY], H0 + 11);
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 20);
    one(
      "an entry refused when checked is listed once",
      [rec, cy, p],
      H0 + 30,
      /^(?!(.*that address holds no seat){3})(?=.*that address holds no seat)/,
    );
  }
  {
    // Copies of one record merge: the union of their signatures, the earliest anchor for each.
    const { body } = twoFounders();
    const rk = rekeyOf(id, id, H0 + 10, BEN, CY);
    one(
      "copies of one record merge their signatures",
      [
        asSigned(body, [ADA], H0 + 5),
        asSigned(body, [BEN], H0 + 1),
        asSigned(body, [ADA], H0 + 3),
        asSigned(rk, [BEN, CY], H0 + 11),
        asSigned(rk, [ADA], H0 + 12),
      ],
      H0 + 20,
      /(?=.*"type":"formation","effective":900003,"provisional":false,"status":"applied")(?=.*"type":"rekey","effective":900012,"provisional":false,"status":"applied")/,
    );
  }
  {
    // Unanchored records take effect at the heights they declare; a projection only runs clocks.
    const { body } = twoFounders();
    const f = asSigned(body, [ADA, BEN], null);
    const p = asSigned(prop(f.id, f.id, H0 + 10, {}), [ADA], null);
    const y = [ADA, BEN].map((k) => asSigned(ballotOf(f.id, p.id, k, "yes"), [k], null));
    const r = asSigned(
      res(
        f.id,
        p.id,
        H0 + 20,
        p.id,
        y.map((x) => x.id),
        T(10_000_000, 0, 0, true),
        "consent",
      ),
      [ADA],
      null,
    );
    list.push({
      name: "a provisional projection never moves when records took effect",
      records: [f, p, ...y, r],
      folds: [
        [H0 + 30, true],
        [H0 + 30 + BLOCKS_PER_YEAR, true],
        [end + BLOCKS_PER_YEAR, true],
      ],
      want: /^(?!.*took effect after its own vote closed)(?=.*"type":"resolution","effective":900020,"provisional":true,"status":"applied")/,
    });
  }
  {
    // Ballots count from their anchor, as known at the fold's height.
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const yes = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 600);
    list.push({
      name: "a fold at a past height does not count ballots anchored after it",
      records: [rec, p, yes],
      folds: [
        [H0 + 500, false],
        [H0 + 700, false],
      ],
      want: /waiting for its Bitcoin anchor/,
    });
    const later = asSigned(ballotOf(id, p.id, ADA, "yes"), [ADA], H0 + 40);
    const r = asSigned(
      res(id, p.id, H0 + 21, p.id, [later.id], T(6_000_000, 0, 0, true), "consent"),
      [ADA],
      H0 + 22,
    );
    one(
      "a consent resolution counts only ballots anchored by the block it takes effect",
      [rec, p, later, r],
      H0 + 100,
      /was anchored after this resolution/,
    );
  }
  {
    // Actions are checked again when a resolution enacts them.
    const renew = {
      decision: "founder_renew" as const,
      action: { type: "renew_founder" as const, address: ADA.address, term: 2 },
    };
    const p1 = asSigned(prop(id, id, end - 3000, renew), [BEN], end - 2999);
    const p2 = asSigned(
      prop(id, p1.id, end - 2995, { ...renew, title: "Again" }),
      [BEN],
      end - 2994,
    );
    const b1 = yesAll(id, p1.id, end - 2990);
    const b2 = yesAll(id, p2.id, end - 2990);
    const all = T(10_000_000, 0, 0, true);
    const r1 = asSigned(
      res(
        id,
        p2.id,
        end - 2980,
        p1.id,
        b1.map((x) => x.id),
        all,
        "consent",
      ),
      [BEN],
      end - 2979,
    );
    const r2 = asSigned(
      res(
        id,
        r1.id,
        end - 2970,
        p2.id,
        b2.map((x) => x.id),
        all,
        "consent",
      ),
      [BEN],
      end - 2969,
    );
    one(
      "a second renewal of the same term is refused",
      [rec, p1, p2, ...b1, ...b2, r1, r2],
      end + 10,
      /the next term is term 3/,
    );
  }
  {
    const appoint = {
      decision: "founder_appoint" as const,
      action: {
        type: "appoint_founder" as const,
        founder: { address: CY.address, name: "Cy", role: "CTO" },
      },
    };
    const p1 = asSigned(prop(id, id, H0 + 10, appoint), [ADA], H0 + 10);
    const p2 = asSigned(prop(id, p1.id, H0 + 11, { ...appoint, title: "Again" }), [ADA], H0 + 11);
    const b1 = yesAll(id, p1.id, H0 + 20);
    const b2 = yesAll(id, p2.id, H0 + 20);
    const all = T(10_000_000, 0, 0, true);
    const r1 = asSigned(
      res(
        id,
        p2.id,
        H0 + 30,
        p1.id,
        b1.map((x) => x.id),
        all,
        "consent",
      ),
      [ADA],
      H0 + 31,
    );
    const r2 = asSigned(
      res(
        id,
        r1.id,
        H0 + 40,
        p2.id,
        b2.map((x) => x.id),
        all,
        "consent",
      ),
      [ADA],
      H0 + 41,
    );
    one(
      "a second appointment never overwrites a seat",
      [rec, p1, p2, ...b1, ...b2, r1, r2],
      H0 + 50,
      /that address already holds a seat/,
    );
    const rs = asSigned(resignOf(id, id, H0 + 10, BEN), [BEN], H0 + 11);
    const back = asSigned(
      prop(id, rs.id, H0 + 20, {
        decision: "founder_appoint",
        action: {
          type: "appoint_founder",
          founder: { address: BEN.address, name: "Ben", role: "Advisor" },
        },
      }),
      [ADA],
      H0 + 20,
    );
    const y = asSigned(ballotOf(id, back.id, ADA, "yes"), [ADA], H0 + 25);
    const r = asSigned(
      res(
        id,
        back.id,
        H0 + 30,
        back.id,
        [y.id],
        { ...T(6_000_000, 0, 0, true), total: 6_000_000 },
        "consent",
      ),
      [ADA],
      H0 + 31,
    );
    one(
      "appointing a former founder seats them again on the same seat",
      [rec, rs, back, y, r],
      H0 + 40,
      new RegExp(
        `"address":"${BEN.address}","status":"seated","term":2,"term_start":${String(H0 + 31)}`,
      ),
    );
  }
  {
    const v = {
      ...defaultVesting(H0),
      milestones: [
        {
          id: "launch",
          title: "Launch",
          shares: 1_000_000,
          resolver: { by: "vote" as const },
          deadline: H0 + 3000,
        },
      ],
    };
    const f = asSigned(
      formation(
        [ADA, BEN],
        [issuance(ADA, 6_000_000, defaultVesting(H0)), issuance(BEN, 4_000_000, v)],
      ),
      [ADA, BEN],
      H0 + 1,
    );
    const act = {
      decision: "milestone" as const,
      action: { type: "milestone" as const, lot: `${f.id}:1`, milestone: "launch" },
    };
    const p1 = asSigned(prop(f.id, f.id, H0 + 10, act), [ADA], H0 + 10);
    const p2 = asSigned(
      prop(f.id, p1.id, H0 + 11, { ...act, title: "Again", closes: H0 + 4000 }),
      [ADA],
      H0 + 11,
    );
    const a1 = asSigned(ballotOf(f.id, p1.id, ADA, "yes"), [ADA], H0 + 20);
    const a2 = asSigned(ballotOf(f.id, p2.id, ADA, "yes"), [ADA], H0 + 20);
    const six = T(6_000_000, 0, 0, true);
    const r1 = asSigned(res(f.id, p2.id, H0 + 30, p1.id, [a1.id], six, "consent"), [ADA], H0 + 31);
    const r2 = asSigned(
      res(f.id, r1.id, H0 + 3500, p2.id, [a2.id], six, "consent"),
      [ADA],
      H0 + 3501,
    );
    one(
      "a milestone resolved twice cannot forfeit shares that already vested",
      [f, p1, p2, a1, a2, r1, r2],
      H0 + 4000,
      /that milestone is already resolved/,
    );
  }
  {
    // A late renewal restores the founder's cancelled shares only if the class still has room.
    const c = defaultCharter();
    (c.classes[0] as Charter["classes"][number]).authorized = 10_000_000;
    c.decisions.issue = { by: "founders" };
    const f = twoFounders(c);
    const renew = (k: Key) => ({
      decision: "founder_renew" as const,
      title: `Renew ${k.name}`,
      action: { type: "renew_founder" as const, address: k.address, term: 2 },
    });
    const p = asSigned(
      prop(f.id, f.id, end - 1100, { ...renew(ADA), closes: end }),
      [BEN],
      end - 1099,
    );
    const y = yesAll(f.id, p.id, end - 900);
    const r = asSigned(
      res(
        f.id,
        p.id,
        end + 3,
        p.id,
        y.map((x) => x.id),
        T(10_000_000, 0, 0, true),
      ),
      [BEN],
      end + 5,
    );
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: f.id,
        prev: r.id,
        height: end + 10,
        authority: "founders",
        issuances: [issuance(CY, 2_000_000)],
      } satisfies IssueBody,
      [ADA, CY],
      end + 11,
    );
    const p2 = asSigned(prop(f.id, iss.id, end + 20, renew(BEN)), [ADA], end + 21);
    const z = asSigned(ballotOf(f.id, p2.id, ADA, "yes"), [ADA], end + 30);
    const r2 = asSigned(
      res(f.id, p2.id, end + 31, p2.id, [z.id], T(6_000_000, 0, 0, true), "consent"),
      [ADA],
      end + 32,
    );
    one(
      "a late renewal cannot restore shares past the authorized count",
      [f.rec, p, ...y, r, iss, p2, z, r2],
      end + 100,
      /restoring the founder's cancelled shares/,
    );
  }
  {
    // Founder consent: a seated founder with no votes still says yes or no.
    const c = defaultCharter();
    c.decisions.sale = { by: "vote", threshold_bp: 5000, quorum_bp: 0, founder_consent: true };
    const f = asSigned(formation([ADA, BEN], [issuance(ADA, 6_000_000)], c), [ADA, BEN], H0 + 1);
    const sale = asSigned(prop(f.id, f.id, H0 + 10, { decision: "sale" }), [ADA], H0 + 10);
    one(
      "a seated founder with no votes can still give consent",
      [f, sale, ...yesAll(f.id, sale.id, H0 + 20)],
      H0 + 2000,
      new RegExp(
        `"voter":"${BEN.address}","choice":"yes","weight":0,"anchored":${String(H0 + 20)},"counted":true`,
      ),
    );
  }
  {
    // Votes follow the holder across key changes.
    const p = asSigned(prop(id, id, H0 + 10, {}), [ADA], H0 + 10);
    const rk = asSigned(rekeyOf(id, p.id, H0 + 20, BEN, CY), [ADA, BEN, CY], H0 + 21);
    const fromNew = asSigned(ballotOf(id, p.id, CY, "yes"), [CY], H0 + 30);
    const fromOld = asSigned(ballotOf(id, p.id, BEN, "no"), [BEN], H0 + 31);
    one(
      "after a rekey the new key casts the old key's snapshot weight",
      [rec, p, rk, fromNew, fromOld],
      H0 + 2000,
      new RegExp(
        `(?=.*this key had moved to a new key when the ballot was anchored)(?=.*"voter":"${CY.address}","choice":"yes","weight":4000000,"anchored":${String(H0 + 30)},"counted":true)`,
      ),
    );
    const rs = asSigned(resignOf(id, id, H0 + 10, BEN), [BEN], H0 + 11);
    const onto = asSigned(rekeyOf(id, rs.id, H0 + 20, ADA, BEN), [ADA, BEN], H0 + 21);
    one(
      "a rekey onto an address whose seat has ended is refused",
      [rec, rs, onto],
      H0 + 30,
      /the new address held a seat before/,
    );
    const j1 = asSigned(rekeyOf(id, id, H0 + 10, BEN, CY), [ADA, BEN, CY], H0 + 11);
    const j2 = asSigned(rekeyOf(id, j1.id, H0 + 12, CY, DEE), [ADA, CY, DEE], H0 + 13);
    const j3 = asSigned(rekeyOf(id, j2.id, H0 + 14, DEE, BEN), [ADA, DEE, BEN], H0 + 15);
    const rm = asSigned(
      prop(id, j3.id, H0 + 20, {
        decision: "founder_remove",
        title: "Remove Dee",
        action: { type: "remove_founder", address: DEE.address },
      }),
      [ADA],
      H0 + 20,
    );
    one(
      "an action names a founder by any key they have held, in rekey order",
      [rec, j1, j2, j3, rm],
      H0 + 30,
      /"type":"proposal","effective":900020,"provisional":false,"status":"applied"/,
    );
  }
  runScenarios(
    "rules",
    `Rules a second implementation is most likely to get wrong: the register is the same whatever order records arrive in, copies of a record merge, a projection never moves when records took effect, ballots follow anchors and holders, and actions are checked again when enacted. ${SCENARIO_FORMAT}`,
    list,
  );
}

// ---------------------------------------------------------------------------------------------
// witness.json
// ---------------------------------------------------------------------------------------------

function witnessCases() {
  const list: Scenario[] = [];
  const closes = H0 + 10 + BLOCKS_PER_WEEK;
  const sigsOf = (...rs: SignedRecord[]) =>
    rs.flatMap((r) => [...r.signatures.keys()].map((a) => `${r.id}:${a}`)).sort();
  const cp = (v: RecordId, prev: SignedRecord | null, height: Height, seen: SignedRecord[]) =>
    asSigned(
      {
        cohold: 1,
        type: "checkpoint",
        venture: v,
        prev: prev?.id ?? null,
        height,
        seen: sigsOf(...seen),
      } satisfies CheckpointBody,
      [WIT],
      height,
    );
  const T = { yes: 6_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
  const rollback = (charter: Charter) => {
    const f = twoFounders(charter);
    const p = asSigned(prop(f.id, f.id, H0 + 10, {}), [ADA], H0 + 10);
    const yes = asSigned(ballotOf(f.id, p.id, ADA, "yes"), [ADA], H0 + 20);
    const hidden = asSigned(ballotOf(f.id, p.id, BEN, "no"), [BEN], H0 + 30);
    const r = asSigned(
      {
        cohold: 1,
        type: "resolution",
        venture: f.id,
        prev: p.id,
        height: closes + 1,
        proposal: p.id,
        basis: "deadline",
        ballots: [yes.id],
        tally: T,
      } satisfies ResolutionBody,
      [ADA],
      closes + 1,
    );
    return { ...f, p, yes, hidden, r };
  };
  {
    const x = rollback(defaultCharter());
    list.push({
      name: "no witness: a ballot anchored before the close but revealed after the resolution undoes it",
      records: [x.rec, x.p, x.yes, x.r, x.hidden],
      folds: [[closes + 100, false]],
      want: /(?=.*"status":"rejected")(?=.*"status":"closed")/,
    });
  }
  {
    const x = rollback(defaultCharter(WIT.address));
    const c1 = cp(x.id, null, H0 + 2, [x.rec]);
    const c2 = cp(x.id, c1, H0 + 11, [x.p]);
    const c3 = cp(x.id, c2, H0 + 21, [x.yes]);
    const c4 = cp(x.id, c3, closes + 2, [x.r]);
    const c5 = cp(x.id, c4, closes + 50, [x.hidden]);
    list.push({
      name: "witness: the same ballot counts from the checkpoint that first lists it, after the close, so the resolution stands",
      records: [x.rec, x.p, x.yes, x.r, x.hidden, c1, c2, c3, c4, c5],
      folds: [
        [H0 + 15, false],
        [closes + 100, false],
      ],
      want: /"status":"resolved".*"checkpoints":5/,
    });
  }
  {
    const f = twoFounders(defaultCharter(WIT.address));
    const published = asSigned(prop(f.id, f.id, H0 + 10, {}), [ADA], H0 + 10);
    const rival = asSigned(prop(f.id, f.id, H0 + 5, { title: "A rival plan" }), [BEN], H0 + 5);
    const c1 = cp(f.id, null, H0 + 2, [f.rec]);
    const c2 = cp(f.id, c1, H0 + 11, [published]);
    const c3 = cp(f.id, c2, H0 + 300, [rival]);
    list.push({
      name: "witness: an entry anchored first but published later does not take the slot",
      records: [f.rec, published, rival, c1, c2, c3],
      folds: [[H0 + 400, false]],
      want: /another entry took this place|"status":"orphaned"/,
    });
  }
  {
    const f = twoFounders(defaultCharter(WIT.address));
    const c1 = cp(f.id, null, H0 + 2, [f.rec]);
    const p = asSigned(prop(f.id, f.id, H0 + 500, {}), [ADA], H0 + 500);
    const late = cp(f.id, c1, H0 + 1200, [p]);
    list.push({
      name: "witness silent past its grace: signatures it never listed count from their anchors, never before the silence ran out, and its later checkpoints do not count",
      records: [f.rec, p, c1, late],
      folds: [
        [H0 + 900, false],
        [H0 + 1100, false],
        [H0 + 1300, false],
        [H0 + 50_000, true],
      ],
      want: /"silent_from":901010/,
    });
  }
  {
    const f = twoFounders(defaultCharter(WIT.address));
    const p = asSigned(prop(f.id, f.id, H0 + 10, {}), [ADA], H0 + 10);
    const c1 = cp(f.id, null, H0 + 2, [f.rec]);
    const honest = cp(f.id, c1, H0 + 20, []);
    const forged = cp(f.id, c1, H0 + 30, [p]);
    const impostor = asSigned(
      { ...(forged.body as CheckpointBody), height: H0 + 25 },
      [ADA],
      H0 + 25,
    );
    list.push({
      name: "witness equivocates: the earliest of two checkpoints after the same one counts, the other is proof; a checkpoint by anyone else has no effect",
      records: [f.rec, p, c1, honest, forged, impostor],
      folds: [[H0 + 100, false]],
      want: /equivocated.*not signed by the venture's witness|not signed by the venture's witness.*equivocated/,
    });
  }
  {
    const f = twoFounders(defaultCharter(WIT.address));
    const p = asSigned(prop(f.id, f.id, H0 + 10, {}), [ADA], H0 + 10);
    const c1 = cp(f.id, null, H0 + 2, [f.rec]);
    const stuck = asSigned(cp(f.id, c1, H0 + 11, [p]).body as CheckpointBody, [WIT], null);
    const c3 = cp(f.id, stuck, H0 + 60, []);
    const high = asSigned(
      { ...(cp(f.id, c3, H0 + 90, []).body as CheckpointBody) },
      [WIT],
      H0 + 80,
    );
    list.push({
      name: "a checkpoint whose proof never completes counts from its next anchored descendant; one anchored below its declared height counts from its anchor",
      records: [f.rec, p, c1, stuck, c3, high],
      folds: [
        [H0 + 50, false],
        [H0 + 100, false],
      ],
      want: /"checkpoints":4,"last":900080/,
    });
  }
  runScenarios(
    "witness",
    `The publication witness (DECISIONS D16, REGISTER.md section 15): a signature counts from the later of its anchor and the first checkpoint on the witness's chain that lists it. ${SCENARIO_FORMAT} Each state also has \`witness\`: the chain as the fold counts it.`,
    list,
  );
}

if (import.meta.main) {
  mkdirSync(OUT, { recursive: true });
  canonicalCases();
  records();
  parseCases();
  await stamps();
  vestingCases();
  countCases();
  charterCases();
  await venture();
  refusals();
  seats();
  rules();
  witnessCases();
}
