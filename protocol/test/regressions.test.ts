/**
 * Regressions for the issues found while writing the specs. "#N" is the item's number in the first
 * Open issues list of docs/specs/REGISTER.md; the rules that replaced them are now in that spec's
 * body. Each test is the reproduction as it was found, asserting the new rule.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";
import { checkSignature, type Signer, signRecord, verifyBundle } from "../src/bundle.ts";
import { CanonicalError, canonicalJson, sha256Hex } from "../src/canonical.ts";
import { defaultCharter, defaultVesting } from "../src/defaults.ts";
import { explain, redline } from "../src/explain.ts";
import { fold, type SignedRecord, type VentureState } from "../src/fold.ts";
import { needsFor } from "../src/needs.ts";
import { ParseError, parseBody, parseCharter } from "../src/parse.ts";
import { RECORD_MIME, recordBytes } from "../src/records.ts";
import { stateRootOf } from "../src/root.ts";
import type {
  BallotBody,
  Charter,
  IssueBody,
  ProposalBody,
  RecordId,
  RekeyBody,
  ResignBody,
  ResolutionBody,
  Tally,
  UpdateBody,
} from "../src/types.ts";
import { BLOCKS_PER_YEAR } from "../src/vesting.ts";
import {
  ADA,
  asSigned,
  BEN,
  CY,
  DEE,
  formation,
  H0,
  issuance,
  type Key,
  SIGNED_AT,
  twoFounders,
} from "./kit.ts";

const END = H0 + 2 * BLOCKS_PER_YEAR;
const at = (h: number, provisional = false) => ({ at: h, provisional });

function prop(
  v: RecordId,
  prev: RecordId,
  height: number,
  patch: Partial<ProposalBody> = {},
): ProposalBody {
  return {
    cohold: 1,
    type: "proposal",
    venture: v,
    prev,
    height,
    decision: "general",
    title: "Adopt the roadmap",
    text: "",
    action: null,
    closes: height + 1008,
    ...patch,
  };
}

function bal(v: RecordId, p: RecordId, k: Key, choice: BallotBody["choice"] = "yes"): BallotBody {
  return { cohold: 1, type: "ballot", venture: v, proposal: p, voter: k.address, choice };
}

const T = (yes: number, no = 0, abstain = 0, passed = true, total = 10_000_000): Tally => ({
  yes,
  no,
  abstain,
  total,
  passed,
});

function res(
  v: RecordId,
  prev: RecordId,
  height: number,
  p: RecordId,
  ballots: SignedRecord[],
  tally: Tally,
  basis: ResolutionBody["basis"] = "consent",
): ResolutionBody {
  return {
    cohold: 1,
    type: "resolution",
    venture: v,
    prev,
    height,
    proposal: p,
    basis,
    ballots: ballots.map((b) => b.id).sort(),
    tally,
  };
}

function rekey(v: RecordId, prev: RecordId, height: number, from: Key, to: Key): RekeyBody {
  return {
    cohold: 1,
    type: "rekey",
    venture: v,
    prev,
    height,
    from: from.address,
    to: to.address,
  };
}

function resign(v: RecordId, prev: RecordId, height: number, k: Key): ResignBody {
  return { cohold: 1, type: "resign", venture: v, prev, height, address: k.address };
}

function update(v: RecordId, title: string, height: number): UpdateBody {
  return { cohold: 1, type: "update", venture: v, title, text: "Progress.", height };
}

const entries = (s: VentureState, r: SignedRecord) =>
  s.entries.filter((e) => e.id === r.id).map((e) => [e.status, e.reason]);
const seatOf = (s: VentureState, k: Key) => s.seats.find((x) => x.address === k.address);

/** Three founders, 5, 3 and 2 million fully vested shares, the default charter. */
function threeFounders(charter: Charter = defaultCharter()) {
  const body = formation(
    [ADA, BEN, CY],
    [issuance(ADA, 5_000_000), issuance(BEN, 3_000_000), issuance(CY, 2_000_000)],
    charter,
  );
  const rec = asSigned(body, [ADA, BEN, CY], H0 + 1);
  return { rec, id: rec.id };
}

// -------------------------------------------------------------------------------------------------
// Determinism: two honest verifiers given the same records must agree.
// -------------------------------------------------------------------------------------------------

describe("determinism", () => {
  test("#1 fork choice does not depend on the order of the records", () => {
    const c = defaultCharter();
    c.decisions.issue = { by: "founders" };
    const { rec, id } = twoFounders(c);
    // A proposal declared after both terms end, and an issue completed before they end.
    const late = asSigned(prop(id, id, END + 10), [ADA], END + 11);
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: id,
        height: END - 100,
        authority: "founders",
        issuances: [issuance(CY, 1000)],
      } satisfies IssueBody,
      [ADA, BEN, CY],
      END - 99,
    );
    const one = fold([rec, late, iss], at(END + 20));
    const two = fold([rec, iss, late], at(END + 20));
    assert.deepEqual(one, two);
    assert.deepEqual(entries(one, iss), [["applied", null]]);
    assert.deepEqual(entries(one, late), [
      ["orphaned", "another entry took this place in the register first"],
    ]);
  });

  test("#2 an entry without the signatures it needs has no effect, lapses included", () => {
    const { rec, id } = twoFounders();
    const unsigned = asSigned(prop(id, id, END + 10), [], null);
    const rs = asSigned(resign(id, id, END - 100, BEN), [BEN], END - 99);
    const withIt = fold([rec, unsigned, rs], at(END + 20));
    const without = fold([rec, rs], at(END + 20));
    assert.deepEqual(entries(withIt, rs), [["applied", null]]);
    assert.equal(stateRootOf(withIt), stateRootOf(without));
  });

  test("#3 a record refused when checked is listed once", () => {
    const { rec, id } = twoFounders();
    // Cy holds no seat: the resignation is complete but invalid. A valid proposal completes later.
    const cy = asSigned(resign(id, id, H0 + 10, CY), [CY], H0 + 11);
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 20);
    const s = fold([rec, cy, p], at(H0 + 30));
    assert.deepEqual(entries(s, cy), [["rejected", "that address holds no seat"]]);
    assert.equal(s.issues.filter((i) => i.record === cy.id).length, 1);
    assert.deepEqual(entries(fold([rec, cy], at(H0 + 30)), cy), [
      ["rejected", "that address holds no seat"],
    ]);
  });

  test("#15 copies of one record merge their signatures, earliest anchor first", () => {
    const { body, id } = twoFounders();
    const s = fold(
      [asSigned(body, [ADA], H0 + 5), asSigned(body, [BEN], H0 + 1), asSigned(body, [ADA], H0 + 3)],
      at(H0 + 10),
    );
    assert.deepEqual(
      s.entries.map((e) => [e.status, e.effective]),
      [["applied", H0 + 3]],
    );
    // A register entry too: each copy carries part of what it needs.
    const f = twoFounders().rec;
    const rk = rekey(id, id, H0 + 10, BEN, CY);
    const merged = fold(
      [f, asSigned(rk, [BEN, CY], H0 + 11), asSigned(rk, [ADA], H0 + 12)],
      at(H0 + 20),
    );
    assert.deepEqual(
      merged.entries.map((e) => [e.type, e.status, e.signers]),
      [
        ["formation", "applied", [ADA.address, BEN.address].sort()],
        ["rekey", "applied", [ADA.address, BEN.address, CY.address].sort()],
      ],
    );
  });

  test("#15 two different formations are still an error", () => {
    const { rec } = twoFounders();
    const other = asSigned(formation([ADA, BEN], [], defaultCharter(), H0 + 1), [ADA, BEN], H0 + 2);
    assert.throws(
      () => fold([rec, other, rec], at(H0 + 10)),
      /expected exactly one formation record, found 2/,
    );
  });
});

// -------------------------------------------------------------------------------------------------
// Wrong outcomes
// -------------------------------------------------------------------------------------------------

describe("time", () => {
  test("a projection runs the clocks forward without moving when records took effect", () => {
    const { body } = twoFounders();
    const rec = asSigned(body, [ADA, BEN], null);
    const id = rec.id;
    const p = asSigned(prop(id, id, H0 + 10), [ADA], null);
    const y = [
      asSigned(bal(id, p.id, ADA), [ADA], null),
      asSigned(bal(id, p.id, BEN), [BEN], null),
    ];
    const r = asSigned(res(id, p.id, H0 + 20, p.id, y, T(10_000_000)), [ADA], null);
    // What clocks change (vesting, lapses, closes) is left out; everything else must stay put.
    const fixed = (s: VentureState) => ({
      entries: s.entries,
      issues: s.issues,
      proposals: s.proposals.map((x) => ({
        ...x,
        status: x.status === "closed" ? "open" : x.status,
      })),
    });
    const tip = fold([rec, p, ...y, r], at(H0 + 30, true));
    assert.deepEqual(
      tip.entries.map((e) => [e.type, e.status, e.effective]),
      [
        ["formation", "applied", H0],
        ["proposal", "applied", H0 + 10],
        ["resolution", "applied", H0 + 20],
      ],
    );
    for (const later of [H0 + 30 + BLOCKS_PER_YEAR, END + BLOCKS_PER_YEAR]) {
      const s = fold([rec, p, ...y, r], at(later, true));
      assert.deepEqual(fixed(s), fixed(tip), `projected to ${String(later)}`);
    }
  });

  test("#4 a fold at a past height does not count ballots anchored after it", () => {
    const { rec, id } = twoFounders();
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const yes = asSigned(bal(id, p.id, ADA), [ADA], H0 + 600);
    const before = fold([rec, p, yes], at(H0 + 500));
    assert.equal(before.proposals[0]?.tally.yes, 0);
    assert.deepEqual(
      before.proposals[0]?.ballots.map((b) => [b.counted, b.anchored, b.note]),
      [[false, null, "waiting for its Bitcoin anchor"]],
    );
    assert.equal(fold([rec, p, yes], at(H0 + 700)).proposals[0]?.tally.yes, 6_000_000);
  });

  test("#4 a consent resolution counts only ballots anchored by the block it takes effect", () => {
    const { rec, id } = twoFounders();
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const yes = asSigned(bal(id, p.id, ADA), [ADA], H0 + 40);
    const r = asSigned(res(id, p.id, H0 + 21, p.id, [yes], T(6_000_000)), [ADA], H0 + 22);
    assert.deepEqual(entries(fold([rec, p, yes, r], at(H0 + 100)), r), [
      ["rejected", `ballot ${yes.id} was anchored after this resolution`],
    ]);
  });
});

describe("actions are checked again when enacted", () => {
  test("#6 a second renewal of the same term is refused", () => {
    const { rec, id } = twoFounders();
    const act = {
      decision: "founder_renew" as const,
      action: { type: "renew_founder" as const, address: ADA.address, term: 2 },
    };
    const p1 = asSigned(prop(id, id, END - 3000, act), [BEN], END - 2999);
    const p2 = asSigned(prop(id, p1.id, END - 2995, { ...act, title: "Again" }), [BEN], END - 2994);
    const ballots = [p1, p2].flatMap((p) => [
      asSigned(bal(id, p.id, ADA), [ADA], END - 2990),
      asSigned(bal(id, p.id, BEN), [BEN], END - 2990),
    ]);
    const r1 = asSigned(
      res(id, p2.id, END - 2980, p1.id, ballots.slice(0, 2), T(10_000_000)),
      [BEN],
      END - 2979,
    );
    const r2 = asSigned(
      res(id, r1.id, END - 2970, p2.id, ballots.slice(2), T(10_000_000)),
      [BEN],
      END - 2969,
    );
    const s = fold([rec, p1, p2, ...ballots, r1, r2], at(END + 10));
    assert.deepEqual(entries(s, r2), [["rejected", "the next term is term 3"]]);
    assert.deepEqual(
      [seatOf(s, ADA)?.term, seatOf(s, ADA)?.term_end],
      [2, END + 2 * BLOCKS_PER_YEAR],
    );
  });

  test("#6 a second appointment never overwrites a seat", () => {
    const { rec, id } = twoFounders();
    const act = {
      decision: "founder_appoint" as const,
      action: {
        type: "appoint_founder" as const,
        founder: { address: CY.address, name: "Cy", role: "CTO" },
      },
    };
    const p1 = asSigned(prop(id, id, H0 + 10, act), [ADA], H0 + 10);
    const p2 = asSigned(prop(id, p1.id, H0 + 11, { ...act, title: "Again" }), [ADA], H0 + 11);
    const b = [p1, p2].flatMap((p) => [
      asSigned(bal(id, p.id, ADA), [ADA], H0 + 20),
      asSigned(bal(id, p.id, BEN), [BEN], H0 + 20),
    ]);
    const r1 = asSigned(
      res(id, p2.id, H0 + 30, p1.id, b.slice(0, 2), T(10_000_000)),
      [ADA],
      H0 + 31,
    );
    const r2 = asSigned(res(id, r1.id, H0 + 40, p2.id, b.slice(2), T(10_000_000)), [ADA], H0 + 41);
    const s = fold([rec, p1, p2, ...b, r1, r2], at(H0 + 50));
    assert.deepEqual(entries(s, r2), [["rejected", "that address already holds a seat"]]);
    assert.equal(seatOf(s, CY)?.term_start, H0 + 31);
  });

  test("#6 appointing a former founder seats them again and keeps their history", () => {
    const { rec, id } = twoFounders();
    const rs = asSigned(resign(id, id, H0 + 10, BEN), [BEN], H0 + 11);
    const p = asSigned(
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
    const y = asSigned(bal(id, p.id, ADA), [ADA], H0 + 25);
    const r = asSigned(
      res(id, p.id, H0 + 30, p.id, [y], T(6_000_000, 0, 0, true, 6_000_000)),
      [ADA],
      H0 + 31,
    );
    const s = fold([rec, rs, p, y, r], at(H0 + 40));
    assert.deepEqual(entries(s, r), [["applied", null]]);
    const seat = seatOf(s, BEN);
    assert.deepEqual(
      [seat?.status, seat?.term, seat?.term_start, seat?.role],
      ["seated", 2, H0 + 31, "Advisor"],
    );
    assert.deepEqual(
      seat?.history.map((x) => x.event),
      ["seated", "resigned", "seated again"],
    );
  });

  test("#6 a milestone resolved twice cannot forfeit shares that already vested", () => {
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
    const id = f.id;
    const act = {
      decision: "milestone" as const,
      action: { type: "milestone" as const, lot: `${id}:1`, milestone: "launch" },
    };
    const p1 = asSigned(prop(id, id, H0 + 10, act), [ADA], H0 + 10);
    const p2 = asSigned(
      prop(id, p1.id, H0 + 11, { ...act, title: "Again", closes: H0 + 4000 }),
      [ADA],
      H0 + 11,
    );
    const a1 = asSigned(bal(id, p1.id, ADA), [ADA], H0 + 20);
    const a2 = asSigned(bal(id, p2.id, ADA), [ADA], H0 + 20);
    const r1 = asSigned(res(id, p2.id, H0 + 30, p1.id, [a1], T(6_000_000)), [ADA], H0 + 31);
    const r2 = asSigned(res(id, r1.id, H0 + 3500, p2.id, [a2], T(6_000_000)), [ADA], H0 + 3501);
    const s = fold([f, p1, p2, a1, a2, r1, r2], at(H0 + 4000));
    assert.deepEqual(entries(s, r2), [["rejected", "that milestone is already resolved"]]);
    const lot = s.lots.find((l) => l.id === `${id}:1`);
    assert.deepEqual([lot?.now.vested, lot?.now.forfeited], [1_000_000, 0]);
  });

  test("#6 a milestone vote that ends after the deadline is refused", () => {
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
    const id = f.id;
    const p = asSigned(
      prop(id, id, H0 + 10, {
        decision: "milestone",
        action: { type: "milestone", lot: `${id}:1`, milestone: "launch" },
        closes: H0 + 4000,
      }),
      [ADA],
      H0 + 10,
    );
    const a = asSigned(bal(id, p.id, ADA), [ADA], H0 + 20);
    const r = asSigned(res(id, p.id, H0 + 3500, p.id, [a], T(6_000_000)), [ADA], H0 + 3501);
    assert.deepEqual(entries(fold([f, p, a, r], at(H0 + 4000)), r), [
      ["rejected", "the milestone's deadline has passed"],
    ]);
  });

  test("#6 an amendment is checked again when enacted", () => {
    const c = defaultCharter();
    c.decisions.issue = { by: "founders" };
    c.classes.push({
      id: "preferred",
      name: "Preferred",
      authorized: 1_000_000,
      votes_per_share: 0,
      sunset: null,
      liquidation_rank: 0,
    });
    const { rec, id } = twoFounders(c);
    const next = structuredClone(c);
    next.version = 2;
    next.classes = next.classes.filter((x) => x.id !== "preferred");
    const p = asSigned(
      prop(id, id, H0 + 10, { decision: "amend", action: { type: "amend", charter: next } }),
      [ADA],
      H0 + 10,
    );
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: p.id,
        height: H0 + 15,
        authority: "founders",
        issuances: [issuance(CY, 1000, null, "preferred")],
      } satisfies IssueBody,
      [ADA, BEN, CY],
      H0 + 16,
    );
    const b = [
      asSigned(bal(id, p.id, ADA), [ADA], H0 + 20),
      asSigned(bal(id, p.id, BEN), [BEN], H0 + 20),
    ];
    const r = asSigned(res(id, iss.id, H0 + 30, p.id, b, T(10_000_000)), [ADA], H0 + 31);
    assert.deepEqual(entries(fold([rec, p, iss, ...b, r], at(H0 + 40)), r), [
      ["rejected", 'class "preferred" still has shares outstanding, so it cannot be removed'],
    ]);
  });

  test("#7 a late renewal cannot restore shares past the authorized count", () => {
    const c = defaultCharter();
    (c.classes[0] as Charter["classes"][number]).authorized = 10_000_000;
    c.decisions.issue = { by: "founders" };
    const { rec, id } = twoFounders(c);
    const renew = (k: Key) => ({
      decision: "founder_renew" as const,
      title: `Renew ${k.name}`,
      action: { type: "renew_founder" as const, address: k.address, term: 2 },
    });
    // Ada is renewed late; Cy is issued the room Ben's cancelled shares left; then Ben is renewed.
    const p = asSigned(prop(id, id, END - 1100, { ...renew(ADA), closes: END }), [BEN], END - 1099);
    const y = [
      asSigned(bal(id, p.id, ADA), [ADA], END - 900),
      asSigned(bal(id, p.id, BEN), [BEN], END - 900),
    ];
    const r = asSigned(res(id, p.id, END + 3, p.id, y, T(10_000_000), "deadline"), [BEN], END + 5);
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: r.id,
        height: END + 10,
        authority: "founders",
        issuances: [issuance(CY, 2_000_000)],
      } satisfies IssueBody,
      [ADA, CY],
      END + 11,
    );
    const p2 = asSigned(prop(id, iss.id, END + 20, renew(BEN)), [ADA], END + 21);
    const z = asSigned(bal(id, p2.id, ADA), [ADA], END + 30);
    const r2 = asSigned(res(id, p2.id, END + 31, p2.id, [z], T(6_000_000)), [ADA], END + 32);
    const s = fold([rec, p, ...y, r, iss, p2, z, r2], at(END + 100));
    assert.deepEqual(entries(s, iss), [["applied", null]]);
    assert.deepEqual(entries(s, r2), [
      [
        "rejected",
        'restoring the founder\'s cancelled shares, class "common" would have 12000000 shares outstanding, more than the 10000000 authorized',
      ],
    ]);
    assert.ok(s.classes.every((x) => x.outstanding <= x.authorized));
  });
});

describe("votes", () => {
  test("#8 a seated founder with no votes can still give consent", () => {
    const c = defaultCharter();
    c.decisions.sale = { by: "vote", threshold_bp: 5000, quorum_bp: 0, founder_consent: true };
    const f = asSigned(formation([ADA, BEN], [issuance(ADA, 6_000_000)], c), [ADA, BEN], H0 + 1);
    const id = f.id;
    const sale = asSigned(prop(id, id, H0 + 10, { decision: "sale" }), [ADA], H0 + 10);
    const yes = [ADA, BEN].map((k) => asSigned(bal(id, sale.id, k), [k], H0 + 20));
    const s = fold([f, sale, ...yes], at(H0 + 2000));
    assert.equal(s.proposals[0]?.tally.passed, true);
    assert.deepEqual(s.proposals[0]?.ballots.find((b) => b.voter === BEN.address)?.counted, true);
    // Without founder consent, a founder with no votes still has no say.
    const general = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const ben = asSigned(bal(id, general.id, BEN), [BEN], H0 + 20);
    assert.equal(
      fold([f, general, ben], at(H0 + 2000)).proposals[0]?.ballots[0]?.note,
      "no votes at the snapshot",
    );
  });

  test("#9 the parser refuses a threshold no vote can pass", () => {
    const c = defaultCharter() as unknown as Record<string, Record<string, unknown>>;
    (c.decisions as Record<string, unknown>).general = {
      by: "vote",
      threshold_bp: 10_000,
      quorum_bp: 0,
      founder_consent: false,
    };
    assert.throws(
      () => parseCharter(c),
      (e: unknown) =>
        e instanceof ParseError &&
        e.message ===
          "charter.decisions.general.threshold_bp: a vote that needs more than all the votes can never pass",
    );
    (
      (c.decisions as Record<string, Record<string, unknown>>).general as Record<string, unknown>
    ).threshold_bp = 9999;
    assert.doesNotThrow(() => parseCharter(c));
  });

  test("two ballots in one block: the lower record id counts, and the note says so", () => {
    const { rec, id } = twoFounders();
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const [low, high] = [
      asSigned(bal(id, p.id, ADA, "yes"), [ADA], H0 + 20),
      asSigned(bal(id, p.id, ADA, "no"), [ADA], H0 + 20),
    ].sort((a, b) => (a.id < b.id ? -1 : 1)) as [SignedRecord, SignedRecord];
    const ballots = fold([rec, p, high, low], at(H0 + 100)).proposals[0]?.ballots ?? [];
    assert.deepEqual(
      ballots.map((b) => [b.id, b.counted, b.note]),
      [
        [low.id, true, null],
        [
          high.id,
          false,
          "anchored in the same block as this voter's other ballot, which counts (the lower record id wins)",
        ],
      ],
    );
  });
});

describe("key changes", () => {
  test("#10 after a rekey the new key casts the old key's snapshot weight", () => {
    const { rec, id } = twoFounders();
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const rk = asSigned(rekey(id, p.id, H0 + 20, BEN, CY), [ADA, BEN, CY], H0 + 21);
    const fromNew = asSigned(bal(id, p.id, CY, "yes"), [CY], H0 + 30);
    const fromOld = asSigned(bal(id, p.id, BEN, "no"), [BEN], H0 + 31);
    const s = fold([rec, p, rk, fromNew, fromOld], at(H0 + 2000));
    const ballots = s.proposals[0]?.ballots ?? [];
    assert.deepEqual(
      ballots.map((b) => [b.voter, b.weight, b.counted, b.note]),
      [
        [BEN.address, 0, false, "this key had moved to a new key when the ballot was anchored"],
        [CY.address, 4_000_000, true, null],
      ].sort((a, b) => ((a[0] as string) < (b[0] as string) ? -1 : 1)),
    );
    assert.deepEqual([s.proposals[0]?.tally.yes, s.proposals[0]?.tally.no], [4_000_000, 0]);
    // A ballot the old key cast before the rekey is still the holder's ballot.
    const early = asSigned(bal(id, p.id, BEN, "no"), [BEN], H0 + 15);
    const t = fold([rec, p, rk, fromNew, early], at(H0 + 2000)).proposals[0]?.tally;
    assert.deepEqual([t?.yes, t?.no], [0, 4_000_000]);
  });

  test("#10 a founder's consent follows them to a new key", () => {
    const c = defaultCharter();
    c.decisions.sale = { by: "vote", threshold_bp: 5000, quorum_bp: 0, founder_consent: true };
    const { rec, id } = twoFounders(c);
    const p = asSigned(prop(id, id, H0 + 10, { decision: "sale" }), [ADA], H0 + 10);
    const rk = asSigned(rekey(id, p.id, H0 + 20, ADA, DEE), [ADA, BEN, DEE], H0 + 21);
    const yes = [DEE, BEN].map((k) => asSigned(bal(id, p.id, k), [k], H0 + 30));
    assert.equal(fold([rec, p, rk, ...yes], at(H0 + 2000)).proposals[0]?.tally.passed, true);
  });

  test("#10 a rekey onto an address whose seat has ended is refused", () => {
    const { rec, id } = twoFounders();
    const rs = asSigned(resign(id, id, H0 + 10, BEN), [BEN], H0 + 11);
    const rk = asSigned(rekey(id, rs.id, H0 + 20, ADA, BEN), [ADA, BEN], H0 + 21);
    const s = fold([rec, rs, rk], at(H0 + 30));
    assert.deepEqual(entries(s, rk), [["rejected", "the new address held a seat before"]]);
    assert.equal(seatOf(s, BEN)?.status, "resigned");
  });

  test("#11 following key changes is cycle-safe", () => {
    const { rec, id } = twoFounders();
    const k1 = asSigned(rekey(id, id, H0 + 10, BEN, CY), [ADA, BEN, CY], H0 + 11);
    const k2 = asSigned(rekey(id, k1.id, H0 + 12, CY, BEN), [ADA, CY, BEN], H0 + 13);
    const removal = (k: Key) =>
      asSigned(
        prop(id, k2.id, H0 + 20, {
          decision: "founder_remove",
          title: `Remove ${k.name}`,
          action: { type: "remove_founder", address: k.address },
        }),
        [ADA],
        H0 + 20,
      );
    for (const k of [BEN, CY]) {
      const p = removal(k);
      assert.deepEqual(entries(fold([rec, k1, k2, p], at(H0 + 30)), p), [["applied", null]]);
    }
    // Three keys round a cycle: every one of them names Ben's seat.
    const j1 = asSigned(rekey(id, id, H0 + 10, BEN, CY), [ADA, BEN, CY], H0 + 11);
    const j2 = asSigned(rekey(id, j1.id, H0 + 12, CY, DEE), [ADA, CY, DEE], H0 + 13);
    const j3 = asSigned(rekey(id, j2.id, H0 + 14, DEE, BEN), [ADA, DEE, BEN], H0 + 15);
    for (const k of [BEN, CY, DEE]) {
      const p = asSigned(
        prop(id, j3.id, H0 + 20, {
          decision: "founder_remove",
          title: `Remove ${k.name}`,
          action: { type: "remove_founder", address: k.address },
        }),
        [ADA],
        H0 + 20,
      );
      assert.deepEqual(entries(fold([rec, j1, j2, j3, p], at(H0 + 30)), p), [["applied", null]]);
    }
  });

  test("a founder's own key does not count toward the registrar for their own rekey", () => {
    const { rec, id } = threeFounders();
    const alone = asSigned(rekey(id, id, H0 + 10, CY, DEE), [ADA, CY, DEE], H0 + 11);
    assert.deepEqual(entries(fold([rec, alone], at(H0 + 20)), alone), [
      ["rejected", "no qualifying signature"],
    ]);
    const two = asSigned(rekey(id, id, H0 + 12, CY, DEE), [ADA, BEN, CY, DEE], H0 + 13);
    assert.deepEqual(entries(fold([rec, two], at(H0 + 20)), two), [["applied", null]]);
    // needsFor asks the same people.
    const s = fold([rec], at(H0 + 20));
    const need = needsFor(s, rekey(id, id, H0 + 12, CY, DEE));
    assert.deepEqual(
      need.groups.map((g) => [g.of, g.k]),
      [[[ADA.address, BEN.address].sort(), 2]],
    );
    // A lone seated founder still signs for themself.
    const two0 = twoFounders();
    const rs = asSigned(resign(two0.id, two0.id, H0 + 10, BEN), [BEN], H0 + 11);
    const lone = asSigned(rekey(two0.id, rs.id, H0 + 20, ADA, DEE), [ADA, DEE], H0 + 21);
    assert.deepEqual(entries(fold([two0.rec, rs, lone], at(H0 + 30)), lone), [["applied", null]]);
  });
});

// -------------------------------------------------------------------------------------------------
// Smaller items
// -------------------------------------------------------------------------------------------------

describe("smaller fixes", () => {
  test("#13 an unanchored update cannot be backdated into a seat its author gave up", () => {
    const { rec, id } = twoFounders();
    const rs = asSigned(resign(id, id, H0 + 100, BEN), [BEN], H0 + 101);
    const backdated = asSigned(update(id, "Backdated", H0 + 50), [BEN], null);
    const s = fold([rec, rs, backdated], at(H0 + 600, true));
    assert.equal(s.updates.length, 0);
    assert.deepEqual(
      s.issues.map((i) => i.reason),
      ["not signed by a founder seated at the time"],
    );
    // A seated founder's unanchored update keeps its date, even projected past the end of the term.
    const note = asSigned(update(id, "Shipped", H0 + 500), [ADA], null);
    for (const h of [H0 + 600, END + BLOCKS_PER_YEAR]) {
      const u = fold([rec, rs, note], at(h, true)).updates;
      assert.deepEqual(
        u.map((x) => [x.author, x.body.height]),
        [[ADA.address, H0 + 500]],
      );
    }
  });

  test("an unanchored update keeps its author when that founder then moves to a new key", () => {
    const { rec, id } = twoFounders();
    // All in one block, none anchored yet: Ada posts, then moves her seat from her key to Cy's.
    const note = asSigned(update(id, "First quarter", H0 + 100), [ADA], null);
    const moved = asSigned(rekey(id, id, H0 + 100, ADA, CY), [ADA, BEN, CY], null);
    const s = fold([rec, note, moved], at(H0 + 101, true));
    assert.deepEqual(s.issues, []);
    assert.deepEqual(
      s.updates.map((u) => u.author),
      [ADA.address],
    );
    // Moving and then resigning gives the seat up: the old key can no longer write into the past.
    const gone = asSigned(resign(id, moved.id, H0 + 100, CY), [CY], null);
    const t = fold([rec, note, moved, gone], at(H0 + 101, true));
    assert.equal(t.updates.length, 0);
    assert.deepEqual(
      t.issues.map((i) => i.reason),
      ["not signed by a founder seated at the time"],
    );
  });

  test("#14 an entry is provisional only when a signature it needed is unanchored", () => {
    const { rec, id } = twoFounders();
    const both = asSigned(prop(id, id, H0 + 10), [ADA, BEN], [H0 + 10, null]);
    for (const provisional of [false, true]) {
      const e = fold([rec, both], at(H0 + 20, provisional)).entries[1];
      assert.deepEqual([e?.status, e?.provisional], ["applied", false]);
    }
    const unanchored = asSigned(prop(id, id, H0 + 10), [BEN], null);
    assert.equal(fold([rec, unanchored], at(H0 + 20, true)).entries[1]?.provisional, true);
  });

  test("#16 a lone surrogate in a body is a reported problem, not a crash", async () => {
    const body = structuredClone(twoFounders().body) as unknown as Record<string, unknown>;
    body.name = "Acme \ud800";
    assert.throws(
      () => parseBody(body),
      (e: unknown) =>
        e instanceof ParseError && e.message === "body.name: must be well-formed text",
    );
    const report = await verifyBundle({
      cohold_bundle: 1,
      venture: "0".repeat(64),
      written_at_height: 0,
      records: [{ body, stamps: [] }],
      anchors: {},
    });
    assert.deepEqual(report.problems, [
      { record: null, reason: "record 0: body.name: must be well-formed text" },
    ]);
  });

  test("#17 canonical JSON refuses a lone surrogate in a key, and a sparse array", () => {
    assert.throws(
      () => canonicalJson({ "\ud800": 1 }),
      (e: unknown) => e instanceof CanonicalError && /key has a lone surrogate/.test(e.message),
    );
    // biome-ignore lint/suspicious/noSparseArray: the hole is the point
    const sparse = [1, , 3];
    assert.throws(
      () => canonicalJson(sparse),
      (e: unknown) =>
        e instanceof CanonicalError && e.message === "[1]: arrays must not have holes",
    );
  });

  test("#18 a stamp must state the record's real length", async () => {
    const { body } = twoFounders();
    const env = structuredClone(await signRecord(body, ADA, SIGNED_AT));
    const length = recordBytes(body).length + 1;
    const message = [
      "oc-stamp:v1",
      `address: ${ADA.address}`,
      `content_hash: sha256:${sha256Hex(recordBytes(body))}`,
      `content_length: ${String(length)}`,
      `content_mime: ${RECORD_MIME}`,
      `signed_at: ${SIGNED_AT}`,
    ].join("\n");
    env.id = sha256Hex(message);
    env.content.length = length;
    env.sig.value = await ADA.signMessage(env.id);
    assert.deepEqual(await checkSignature(body, env), {
      ok: false,
      reason: "the stamp's content length does not match the record",
    });
  });

  test("#18 a stamp from a testnet address is refused", async () => {
    const priv = (7).toString(16).padStart(64, "0");
    const address = addressFromPrivateKey(priv, "p2tr", "testnet");
    const signer: Signer = {
      address,
      signMessage: async (m) => signMessage(address, m, priv, { auxRand: new Uint8Array(32) }),
    };
    const { body } = twoFounders();
    assert.deepEqual(await checkSignature(body, await signRecord(body, signer, SIGNED_AT)), {
      ok: false,
      reason: "the signer is not a mainnet Bitcoin address",
    });
  });

  test("#20 each sentence has its own path, so a redline shows every change", () => {
    const paths = explain(defaultCharter()).map((s) => s.path);
    assert.equal(new Set(paths).size, paths.length);
    const after = defaultCharter();
    after.decisions.dissolve = {
      by: "vote",
      threshold_bp: 6666,
      quorum_bp: 5000,
      founder_consent: false,
    };
    assert.deepEqual(
      redline(defaultCharter(), after)
        .filter((r) => r.kind === "changed")
        .map((r) => [r.path, r.section]),
      [
        ["decisions.dissolve", "decisions"],
        ["exits.dissolve", "exits"],
      ],
    );
  });

  test("#22 proposal refusals use the right article", () => {
    const { rec, id } = twoFounders();
    const bare = asSigned(prop(id, id, H0 + 10, { decision: "amend" }), [ADA], H0 + 10);
    const mism = asSigned(
      prop(id, id, H0 + 10, {
        title: "Mismatch",
        action: { type: "issue", issuances: [issuance(CY, 1)] },
      }),
      [ADA],
      H0 + 10,
    );
    assert.deepEqual(entries(fold([rec, bare], at(H0 + 20)), bare), [
      ["rejected", "an amend proposal needs an action"],
    ]);
    assert.deepEqual(entries(fold([rec, mism], at(H0 + 20)), mism), [
      ["rejected", "an issue action cannot be decided as general"],
    ]);
  });

  test("liquidation rank is its own sentence in the exits section, kept by the company", () => {
    const c = defaultCharter();
    c.classes.push({
      id: "preferred",
      name: "Preferred",
      authorized: 1_000_000,
      votes_per_share: 0,
      sunset: null,
      liquidation_rank: 0,
    });
    (c.classes[0] as Charter["classes"][number]).liquidation_rank = 1;
    const s = explain(c);
    assert.ok(
      s.filter((x) => x.section === "classes").every((x) => !/sale|dissolution/.test(x.text)),
    );
    assert.deepEqual(
      s
        .filter((x) => x.path.endsWith(".liquidation_rank"))
        .map((x) => [x.path, x.section, x.machine, x.text]),
      [
        [
          "classes[0].liquidation_rank",
          "exits",
          false,
          "In a sale or dissolution, Common shares are paid in rank 2.",
        ],
        [
          "classes[1].liquidation_rank",
          "exits",
          false,
          "In a sale or dissolution, Preferred shares are paid first.",
        ],
      ],
    );
  });

  test("rules the fold does not enforce are marked as kept by the company", () => {
    const kept = new Set(["protections", "treasury", "transfers", "exits"]);
    const c = defaultCharter();
    c.clauses = [{ title: "Confidentiality", text: "Owners keep the company's secrets." }];
    for (const s of explain(c)) {
      const want = s.section !== "clauses" && !kept.has(s.section);
      assert.equal(s.machine, want, `${s.path} in ${s.section}`);
    }
  });
});

describe("found in the fold review of 2026-12-19", () => {
  test("a past provisional fold counts a ballot anchored later like one not anchored yet", () => {
    const { rec, id } = twoFounders();
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 11);
    const later = asSigned(bal(id, p.id, ADA), [ADA], H0 + 300);
    const never = asSigned(bal(id, p.id, BEN), [BEN], null);
    const s = fold([rec, p, later, never], at(H0 + 100, true));
    const counted = (k: Key) => s.proposals[0]?.ballots.find((b) => b.voter === k.address)?.counted;
    assert.equal(counted(BEN), true);
    assert.equal(counted(ADA), true);
    // A confirmed fold at that height sees neither.
    const c = fold([rec, p, later, never], at(H0 + 100));
    assert.ok(!c.proposals[0]?.ballots.some((b) => b.counted));
  });

  test("a renewal enacted more than a term after the lapse lapses its new term at its end", () => {
    const c = defaultCharter();
    c.founders.term_blocks = 2000;
    c.founders.renewal_window_blocks = 500;
    const f = asSigned(
      formation([ADA, BEN], [issuance(ADA, 6_000_000), issuance(BEN, 4_000_000)], c),
      [ADA, BEN],
      H0 + 1,
    );
    const id = f.id;
    const end = H0 + 2000;
    const p = asSigned(
      prop(id, id, end + 100, {
        decision: "founder_renew",
        action: { type: "renew_founder", address: ADA.address, term: 2 },
      }),
      [BEN],
      end + 101,
    );
    const y = [
      asSigned(bal(id, p.id, ADA), [ADA], end + 200),
      asSigned(bal(id, p.id, BEN), [BEN], end + 200),
    ];
    // Recorded 2,500 blocks after the old term ended: the new term (2,000 blocks) is over too.
    const r = asSigned(
      res(id, p.id, end + 2500, p.id, y, T(10_000_000), "deadline"),
      [BEN],
      end + 2501,
    );
    const e = end + 2501;
    const ada = (s: VentureState) => s.seats.find((x) => x.address === ADA.address);
    const now = fold([f, p, ...y, r], at(e));
    assert.equal(ada(now)?.term, 2);
    assert.equal(ada(now)?.status, "lapsed");
    assert.equal(ada(now)?.ended_at, end + 2000);
    // One block on, the seat reads the same: the lapse was already counted at the resolution's own
    // height, not found a block later.
    assert.deepEqual(ada(fold([f, p, ...y, r], at(e + 1))), ada(now));
    // So an entry after it can't act on a seat that had already ended.
    const quit: ResignBody = {
      cohold: 1,
      type: "resign",
      venture: id,
      prev: r.id,
      height: end + 2500,
      address: ADA.address,
    };
    const s = fold([f, p, ...y, r, asSigned(quit, [ADA], end + 2500)], at(e + 10));
    assert.equal(ada(s)?.status, "lapsed");
    assert.equal(ada(s)?.ended_at, end + 2000);
  });

  test("a late renewal can't restore shares into a class the charter has since dropped", () => {
    const c = defaultCharter();
    c.founders.term_blocks = 26_280;
    c.classes.push({
      id: "fclass",
      name: "Founder",
      authorized: 10_000_000,
      votes_per_share: 1,
      sunset: null,
      liquidation_rank: 0,
    });
    const vest = {
      start: H0,
      cliff_blocks: 52_560,
      duration_blocks: 210_240,
      period_blocks: 4_380,
      milestones: [],
    };
    const f = asSigned(
      formation([ADA], [issuance(ADA, 1_000_000, vest, "fclass"), issuance(CY, 5_000_000)], c),
      [ADA, CY],
      H0 + 1,
    );
    const id = f.id;
    // Ada lapses before her cliff: all her fclass shares are cancelled, and an amendment drops it.
    const end = H0 + 26_280;
    const c2: Charter = structuredClone(c);
    c2.version = 2;
    c2.classes = c2.classes.filter((x) => x.id !== "fclass");
    const all = T(5_000_000, 0, 0, true, 5_000_000);
    const p1 = asSigned(
      prop(id, id, end + 10, { decision: "amend", action: { type: "amend", charter: c2 } }),
      [CY],
      end + 11,
    );
    const b1 = asSigned(bal(id, p1.id, CY), [CY], end + 20);
    const r1 = asSigned(res(id, p1.id, end + 30, p1.id, [b1], all), [CY], end + 31);
    const p2 = asSigned(
      prop(id, r1.id, end + 40, {
        decision: "founder_renew",
        action: { type: "renew_founder", address: ADA.address, term: 2 },
      }),
      [CY],
      end + 41,
    );
    const b2 = asSigned(bal(id, p2.id, CY), [CY], end + 50);
    const r2 = asSigned(res(id, p2.id, end + 60, p2.id, [b2], all), [CY], end + 61);
    const s = fold([f, p1, b1, r1, p2, b2, r2], at(end + 100));
    const e2 = s.entries.find((x) => x.id === r2.id);
    assert.equal(e2?.status, "rejected");
    assert.match(e2?.reason ?? "", /fclass/);
    // Nothing was restored: Ada holds no shares in a class the charter doesn't have.
    const ada = s.holders.find((h) => h.address === ADA.address);
    assert.equal(ada?.outstanding ?? 0, 0);
  });
});
