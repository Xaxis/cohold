import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultCharter, defaultVesting } from "../src/defaults.ts";
import { count, FoldError, fold, type SignedRecord } from "../src/fold.ts";
import { recordId } from "../src/records.ts";
import type { BallotBody, Charter, ProposalBody, RecordId, ResolutionBody } from "../src/types.ts";
import { BLOCKS_PER_MONTH, BLOCKS_PER_YEAR } from "../src/vesting.ts";
import { ADA, asSigned, BEN, CY, formation, H0, issuance, type Key, twoFounders } from "./kit.ts";

const at = (h: number) => ({ at: h, provisional: false });

function proposal(
  venture: RecordId,
  prev: RecordId,
  height: number,
  patch: Partial<ProposalBody>,
): ProposalBody {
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
    // A little past the minimum, as the app does: the period counts from the proposal's anchor.
    closes: height + 1008 + 12,
    ...patch,
  };
}

function ballot(
  venture: RecordId,
  p: RecordId,
  voter: Key,
  choice: BallotBody["choice"],
): BallotBody {
  return { cohold: 1, type: "ballot", venture, proposal: p, voter: voter.address, choice };
}

function resolution(
  venture: RecordId,
  prev: RecordId,
  height: number,
  p: RecordId,
  ballots: RecordId[],
  tally: ResolutionBody["tally"],
  basis: ResolutionBody["basis"] = "deadline",
): ResolutionBody {
  return {
    cohold: 1,
    type: "resolution",
    venture,
    prev,
    height,
    proposal: p,
    basis,
    ballots: [...ballots].sort(),
    tally,
  };
}

describe("formation", () => {
  test("founders' shares vest on the block schedule", () => {
    const { rec } = twoFounders();
    const before = fold([rec], at(H0 + BLOCKS_PER_YEAR - 1));
    assert.equal(before.holders[0]?.vested, 0, "nothing vests before the cliff");
    assert.equal(before.totals.outstanding, 10_000_000);
    const cliff = fold([rec], at(H0 + BLOCKS_PER_YEAR));
    const ada = cliff.holders.find((h) => h.address === ADA.address);
    assert.equal(ada?.vested, 1_500_000, "a quarter at the one-year cliff");
    const later = fold([rec], at(H0 + BLOCKS_PER_YEAR + BLOCKS_PER_MONTH));
    assert.equal(
      later.holders.find((h) => h.address === ADA.address)?.vested,
      1_625_000,
      "one more month: 1/48",
    );
    // With no renewal vote, the two-year term ends and what is unvested at that point is cancelled.
    const done = fold([rec], at(H0 + 4 * BLOCKS_PER_YEAR + 10));
    assert.equal(done.holders.find((h) => h.address === ADA.address)?.vested, 3_000_000);
    const long = defaultCharter();
    long.founders.term_blocks = 5 * BLOCKS_PER_YEAR;
    const full = fold([twoFounders(long).rec], at(H0 + 4 * BLOCKS_PER_YEAR + 10));
    assert.equal(full.holders.find((h) => h.address === ADA.address)?.vested, 6_000_000);
  });

  test("a formation missing a founder's signature is refused", () => {
    const { body } = twoFounders();
    assert.throws(() => fold([asSigned(body, [ADA], H0 + 1)], at(H0 + 10)), FoldError);
  });

  test("a formation anchored before its claimed height is refused", () => {
    const { body } = twoFounders();
    assert.throws(() => fold([asSigned(body, [ADA, BEN], H0 - 5)], at(H0 + 10)), /anchors it/);
  });

  test("issuing past the authorized count is refused", () => {
    const c = defaultCharter();
    (c.classes[0] as Charter["classes"][number]).authorized = 5_000_000;
    const body = formation([ADA, BEN], [issuance(ADA, 3_000_000), issuance(BEN, 3_000_000)], c);
    assert.throws(() => fold([asSigned(body, [ADA, BEN], H0 + 1)], at(H0 + 10)), /authorized/);
  });

  test("before its anchor, a venture is pending, and provisional mode shows it", () => {
    const { body } = twoFounders();
    const rec = asSigned(body, [ADA, BEN], null);
    const s = fold([rec], at(H0 + 10));
    assert.equal(s.entries[0]?.status, "pending");
    assert.equal(s.holders.length, 0);
    const p = fold([rec], { at: H0 + 10, provisional: true });
    assert.equal(p.holders.length, 2);
    assert.equal(p.entries[0]?.provisional, true);
  });
});

describe("votes", () => {
  test("a share-weighted amendment passes at the deadline and changes the charter", () => {
    const { rec, id } = twoFounders();
    const next = structuredClone(
      rec.body.type === "formation" ? rec.body.charter : defaultCharter(),
    );
    next.version = 2;
    next.founders.term_blocks = 3 * BLOCKS_PER_YEAR;
    const pb = proposal(id, id, H0 + 10, {
      decision: "amend",
      title: "Three-year terms",
      action: { type: "amend", charter: next },
    });
    const prop = asSigned(pb, [ADA], H0 + 12);
    const yes = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], H0 + 100);
    const no = asSigned(ballot(id, prop.id, BEN, "no"), [BEN], H0 + 200);
    // 6M yes vs 4M no: 60% of votes cast, short of the 75% amendment threshold.
    const failed = count(
      defaultCharter().decisions.amend,
      { [ADA.address]: 6_000_000, [BEN.address]: 4_000_000 },
      10_000_000,
      [],
      [
        { voter: ADA.address, choice: "yes" },
        { voter: BEN.address, choice: "no" },
      ],
      "deadline",
    );
    assert.equal(failed.passed, false);
    const res = asSigned(
      resolution(id, prop.id, pb.closes + 1, prop.id, [yes.id, no.id], failed),
      [CY],
      pb.closes + 2,
    );
    const s = fold([rec, prop, yes, no, res], at(pb.closes + 10));
    assert.equal(s.proposals[0]?.status, "resolved");
    assert.equal(s.proposals[0]?.passed, false);
    assert.equal(s.proposals[0]?.enacted, false);
    assert.equal(s.charter.version, 1, "a failed vote changes nothing");
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));

    // Now Ben votes yes: 100%.
    const yes2 = asSigned(ballot(id, prop.id, BEN, "yes"), [BEN], H0 + 200);
    const t = { yes: 10_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res2 = asSigned(
      resolution(id, prop.id, pb.closes + 1, prop.id, [yes.id, yes2.id], t),
      [CY],
      pb.closes + 2,
    );
    const s2 = fold([rec, prop, yes, yes2, res2], at(pb.closes + 10));
    assert.equal(s2.charter.version, 2);
    assert.equal(s2.charter.founders.term_blocks, 3 * BLOCKS_PER_YEAR);
    assert.equal(s2.seats[0]?.term_end, H0 + 2 * BLOCKS_PER_YEAR, "a running term keeps its end");
  });

  test("a resolution that leaves out a valid ballot is rejected", () => {
    const { rec, id } = twoFounders();
    const pb = proposal(id, id, H0 + 10, {});
    const prop = asSigned(pb, [ADA], H0 + 12);
    const yes = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], H0 + 100);
    const no = asSigned(ballot(id, prop.id, BEN, "no"), [BEN], H0 + 101);
    const t = { yes: 6_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, pb.closes + 1, prop.id, [yes.id], t),
      [ADA],
      pb.closes + 2,
    );
    const s = fold([rec, prop, yes, no, res], at(pb.closes + 10));
    assert.equal(s.proposals[0]?.status, "closed");
    assert.match(s.issues[0]?.reason ?? "", /leaves out 1 valid ballot/);
  });

  test("a ballot anchored after the close does not count", () => {
    const { rec, id } = twoFounders();
    const pb = proposal(id, id, H0 + 10, {});
    const prop = asSigned(pb, [ADA], H0 + 12);
    const late = asSigned(ballot(id, prop.id, BEN, "yes"), [BEN], pb.closes + 1);
    const s = fold([rec, prop, late], at(pb.closes + 10));
    assert.equal(s.proposals[0]?.tally.yes, 0);
    assert.equal(s.proposals[0]?.ballots[0]?.note, "anchored after the vote closed");
  });

  test("consent resolves early once yes votes carry it, even against every other vote", () => {
    const { rec, id } = twoFounders();
    const pb = proposal(id, id, H0 + 10, {});
    const prop = asSigned(pb, [ADA], H0 + 12);
    const yes = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], H0 + 20);
    const t = { yes: 6_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, H0 + 21, prop.id, [yes.id], t, "consent"),
      [ADA],
      H0 + 22,
    );
    const s = fold([rec, prop, yes, res], at(H0 + 30));
    assert.equal(s.proposals[0]?.status, "resolved");
    // A passed vote with no action passes, though it enacts nothing.
    assert.equal(s.proposals[0]?.passed, true);
    assert.equal(s.proposals[0]?.enacted, false);
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
  });

  test("a voter's earliest-anchored ballot is the one that counts", () => {
    const { rec, id } = twoFounders();
    const prop = asSigned(proposal(id, id, H0 + 10, {}), [ADA], H0 + 12);
    const first = asSigned(ballot(id, prop.id, BEN, "no"), [BEN], H0 + 30);
    const second = asSigned(ballot(id, prop.id, BEN, "yes"), [BEN], H0 + 40);
    const s = fold([rec, prop, first, second], at(H0 + 50));
    assert.equal(s.proposals[0]?.tally.no, 4_000_000);
    assert.equal(s.proposals[0]?.tally.yes, 0);
  });

  test("votes bought after the proposal do not count: the snapshot is the register before it", () => {
    const c = defaultCharter();
    c.decisions.issue = { by: "founders" };
    const body = formation([ADA, BEN], [issuance(ADA, 6_000_000), issuance(BEN, 4_000_000)], c);
    const rec = asSigned(body, [ADA, BEN], H0 + 1);
    const id = rec.id;
    const prop = asSigned(proposal(id, id, H0 + 10, {}), [ADA], H0 + 12);
    const iss = asSigned(
      {
        cohold: 1,
        type: "issue",
        venture: id,
        prev: prop.id,
        height: H0 + 13,
        authority: "founders",
        issuances: [issuance(CY, 3_000_000)],
      },
      [ADA, BEN, CY],
      H0 + 14,
    );
    const cyVote = asSigned(ballot(id, prop.id, CY, "yes"), [CY], H0 + 20);
    const s = fold([rec, prop, iss, cyVote], at(H0 + 30));
    assert.equal(
      s.holders.find((h) => h.address === CY.address)?.outstanding,
      3_000_000,
      "Cy holds shares now",
    );
    assert.equal(s.proposals[0]?.ballots[0]?.note, "no votes at the snapshot");
    assert.equal(s.proposals[0]?.tally.total, 10_000_000);
  });
});

describe("issuance", () => {
  test("founders cannot issue directly when the charter requires a vote", () => {
    const { rec, id } = twoFounders();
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
    const s = fold([rec, iss], at(H0 + 10));
    assert.match(s.issues[0]?.reason ?? "", /needs a holder vote/);
  });

  test("a vote authorizes, the registrar records, and the recipient accepts", () => {
    const { rec, id } = twoFounders();
    const grant = [issuance(CY, 500_000, defaultVesting(H0 + 100))];
    const pb = proposal(id, id, H0 + 10, {
      decision: "issue",
      title: "Hire Cy",
      action: { type: "issue", issuances: grant },
    });
    const prop = asSigned(pb, [ADA], H0 + 12);
    const y1 = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], H0 + 20);
    const y2 = asSigned(ballot(id, prop.id, BEN, "yes"), [BEN], H0 + 20);
    const t = { yes: 10_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, H0 + 21, prop.id, [y1.id, y2.id], t, "consent"),
      [BEN],
      H0 + 22,
    );
    const issue = {
      cohold: 1 as const,
      type: "issue" as const,
      venture: id,
      prev: res.id,
      height: H0 + 30,
      authority: res.id,
      issuances: grant,
    };
    const noAccept = asSigned(issue, [ADA, BEN], H0 + 31);
    const s0 = fold([rec, prop, y1, y2, res, noAccept], at(H0 + 40));
    assert.match(s0.issues[0]?.reason ?? "", /not yet signed by/);
    // The registrar is a majority of the seated founders: with two, both.
    const oneFounder = asSigned(issue, [ADA, CY], H0 + 31);
    assert.match(
      fold([rec, prop, y1, y2, res, oneFounder], at(H0 + 40)).issues[0]?.reason ?? "",
      /no qualifying signature/,
    );
    const ok = asSigned(issue, [ADA, BEN, CY], H0 + 31);
    const s = fold([rec, prop, y1, y2, res, ok], at(H0 + 40));
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
    assert.equal(s.holders.find((h) => h.address === CY.address)?.outstanding, 500_000);
    assert.equal(s.proposals[0]?.issued, ok.id);
    const twice = asSigned({ ...issue, prev: ok.id, height: H0 + 41 }, [ADA, BEN, CY], H0 + 42);
    const s2 = fold([rec, prop, y1, y2, res, ok, twice], at(H0 + 50));
    assert.match(s2.issues[0]?.reason ?? "", /already issued/);
  });
});

describe("founder seats", () => {
  test("removal without cause cancels unvested shares after 25% acceleration; vested shares stay", () => {
    const { rec, id } = twoFounders();
    const h = H0 + BLOCKS_PER_YEAR + 100; // past the cliff: 1/4 vested
    const pb = proposal(id, id, h, {
      decision: "founder_remove",
      title: "Replace Ben",
      action: { type: "remove_founder", address: BEN.address },
    });
    const prop = asSigned(pb, [ADA], h + 1);
    const y = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], h + 5);
    // Ada alone holds 60%: short of two thirds of all votes, so consent cannot carry it, but at the
    // deadline she is more than two thirds of the votes cast if Ben abstains.
    const ab = asSigned(ballot(id, prop.id, BEN, "abstain"), [BEN], h + 6);
    const t = { yes: 6_000_000, no: 0, abstain: 4_000_000, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, pb.closes + 1, prop.id, [y.id, ab.id], t),
      [ADA],
      pb.closes + 2,
    );
    const s = fold([rec, prop, y, ab, res], at(pb.closes + 10));
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
    const ben = s.seats.find((x) => x.address === BEN.address);
    assert.equal(ben?.status, "removed");
    const stop = pb.closes + 2;
    const months = Math.floor((stop - H0) / BLOCKS_PER_MONTH);
    const vested = Math.floor((4_000_000 * months * BLOCKS_PER_MONTH) / (4 * BLOCKS_PER_YEAR));
    const accel = Math.floor(((4_000_000 - vested) * 2500) / 10_000);
    assert.equal(s.holders.find((x) => x.address === BEN.address)?.outstanding, vested + accel);
    const muchLater = fold([rec, prop, y, ab, res], at(H0 + 5 * BLOCKS_PER_YEAR));
    assert.equal(
      muchLater.holders.find((x) => x.address === BEN.address)?.outstanding,
      vested + accel,
      "nothing more vests after removal",
    );
  });

  test("a term ends by itself; a late renewal reinstates it from where it ended", () => {
    const { rec, id } = twoFounders();
    const end = H0 + 2 * BLOCKS_PER_YEAR;
    const lapsed = fold([rec], at(end));
    assert.equal(lapsed.seats.find((x) => x.address === ADA.address)?.status, "lapsed");
    const vestedAtEnd = lapsed.holders.find((x) => x.address === ADA.address)?.outstanding;
    assert.equal(vestedAtEnd, 3_000_000, "half vested at two years; the rest is cancelled");

    const pb = proposal(id, id, end - 1100, {
      decision: "founder_renew",
      title: "Renew Ada",
      action: { type: "renew_founder", address: ADA.address, term: 2 },
      closes: end,
    });
    const prop = asSigned(pb, [BEN], end - 1099);
    const y1 = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], end - 900);
    const y2 = asSigned(ballot(id, prop.id, BEN, "yes"), [BEN], end - 900);
    const t = { yes: 10_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, end + 3, prop.id, [y1.id, y2.id], t),
      [BEN],
      end + 5,
    );
    const s = fold([rec, prop, y1, y2, res], at(end + 10));
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
    const ada = s.seats.find((x) => x.address === ADA.address);
    assert.equal(ada?.status, "seated");
    assert.equal(ada?.term, 2);
    assert.equal(ada?.term_start, end);
    assert.equal(
      s.holders.find((x) => x.address === ADA.address)?.outstanding,
      6_000_000,
      "renewal restores the unvested shares",
    );
    const gap = fold([rec, prop, y1, y2, res], at(end + 2));
    assert.equal(
      gap.seats.find((x) => x.address === ADA.address)?.status,
      "lapsed",
      "time travel shows the gap honestly",
    );
  });
});

describe("the register", () => {
  test("two entries on the same head: the earlier anchor wins, the other is orphaned", () => {
    const { rec, id } = twoFounders();
    const a = asSigned(proposal(id, id, H0 + 10, { title: "A" }), [ADA], H0 + 20);
    const b = asSigned(proposal(id, id, H0 + 10, { title: "B" }), [BEN], H0 + 15);
    const s = fold([rec, a, b], at(H0 + 30));
    assert.equal(s.head, b.id);
    assert.equal(s.entries.find((e) => e.id === a.id)?.status, "orphaned");
  });

  test("time travel leaves out what took effect later", () => {
    const { rec, id } = twoFounders();
    const a = asSigned(proposal(id, id, H0 + 10, {}), [ADA], H0 + 20);
    assert.equal(fold([rec, a], at(H0 + 19)).proposals.length, 0);
    assert.equal(fold([rec, a], at(H0 + 20)).proposals.length, 1);
  });

  test("an entry claiming a height after its own anchor is rejected", () => {
    const { rec, id } = twoFounders();
    const a = asSigned(proposal(id, id, H0 + 50, {}), [ADA], H0 + 20);
    const s = fold([rec, a], at(H0 + 100));
    assert.match(s.issues[0]?.reason ?? "", /claims a height/);
  });

  test("records for another venture are set aside", () => {
    const { rec, id } = twoFounders();
    const other = asSigned(proposal("f".repeat(64), id, H0 + 10, {}), [ADA], H0 + 20);
    const s = fold([rec, other], at(H0 + 30));
    assert.equal(s.issues[0]?.reason, "belongs to another venture");
  });

  test("rekey moves holdings and the seat, and needs the registrar", () => {
    const { rec, id } = twoFounders();
    const body = {
      cohold: 1 as const,
      type: "rekey" as const,
      venture: id,
      prev: id,
      height: H0 + 10,
      from: BEN.address,
      to: CY.address,
    };
    // Ben alone is not the registrar: a majority of the two seated founders means both.
    const alone = asSigned(body, [BEN, CY], H0 + 11);
    assert.match(
      fold([rec, alone], at(H0 + 20)).issues[0]?.reason ?? "",
      /no qualifying signature/,
    );
    const ok = asSigned(body, [ADA, BEN, CY], H0 + 11);
    const s = fold([rec, ok], at(H0 + 20));
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
    assert.ok(s.seats.some((x) => x.address === CY.address && x.status === "seated"));
    assert.equal(s.holders.find((x) => x.address === CY.address)?.outstanding, 4_000_000);
    assert.equal(recordId(body), ok.id);
  });

  test("an update counts if its signer held a seat when Bitcoin dated it, across key changes", () => {
    const { rec, id } = twoFounders();
    const update = (title: string, height: number) => ({
      cohold: 1 as const,
      type: "update" as const,
      venture: id,
      title,
      text: "News for owners.",
      height,
    });
    // Ben posts with his first key, then moves his seat to Cy's key, then resigns.
    const before = asSigned(update("Before the move", H0 + 5), [BEN], H0 + 6);
    const rekey = asSigned(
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
    const after = asSigned(update("After the move", H0 + 12), [CY], H0 + 13);
    const resign = asSigned(
      {
        cohold: 1,
        type: "resign",
        venture: id,
        prev: rekey.id,
        height: H0 + 20,
        address: CY.address,
      },
      [CY],
      H0 + 21,
    );
    // Signed with the old key after the move, and with the new key after resigning: neither counts.
    const stale = asSigned(update("Old key, too late", H0 + 14), [BEN], H0 + 15);
    const gone = asSigned(update("After resigning", H0 + 30), [CY], H0 + 31);
    const s = fold([rec, before, rekey, after, resign, stale, gone], at(H0 + 40));
    assert.deepEqual(
      s.updates.map((u) => u.body.title),
      ["After the move", "Before the move"],
    );
    assert.deepEqual(
      s.issues
        .filter((i) => i.type === "update")
        .map((i) => i.record)
        .sort(),
      [stale.id, gone.id].sort(),
    );
    // Before its anchor, a provisional fold judges an update by the height its author declared.
    const pending = asSigned(update("Not anchored yet", H0 + 12), [CY], null);
    const p = fold([rec, rekey, pending], { at: H0 + 16, provisional: true });
    assert.deepEqual(
      p.updates.map((u) => u.body.title),
      ["Not anchored yet"],
    );
    assert.equal(fold([rec, rekey, pending], at(H0 + 16)).updates.length, 0);
  });
});

describe("the threat model's cases", () => {
  test("a vote stays open the full minimum period from its anchor, whatever height it claims", () => {
    const { rec, id } = twoFounders();
    // Claimed at H0 + 10 with the shortest legal close, but anchored only at H0 + 900.
    const pb = proposal(id, id, H0 + 10, { closes: H0 + 10 + 1008 });
    const prop = asSigned(pb, [ADA], H0 + 900);
    const s = fold([rec, prop], at(H0 + 901));
    assert.equal(s.proposals[0]?.closes, H0 + 900 + 1008);
    // Ben votes after the claimed close but inside the real period: his ballot counts.
    const no = asSigned(ballot(id, prop.id, BEN, "no"), [BEN], H0 + 1500);
    const s2 = fold([rec, prop, no], at(H0 + 2000));
    assert.equal(s2.proposals[0]?.ballots[0]?.counted, true);
  });

  test("a consent result cannot count a ballot anchored after the close", () => {
    const { rec, id } = twoFounders();
    const pb = proposal(id, id, H0 + 10, {});
    const prop = asSigned(pb, [ADA], H0 + 12);
    const closes = pb.closes;
    const late = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], closes + 5);
    const t = { yes: 6_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, prop.id, closes + 6, prop.id, [late.id], t, "consent"),
      [ADA],
      closes + 7,
    );
    const s = fold([rec, prop, late, res], at(closes + 20));
    assert.notEqual(s.proposals[0]?.status, "resolved");
    assert.match(s.issues[0]?.reason ?? "", /anchored after the vote closed/);
  });

  test("a founder cannot dodge a removal vote by moving to a new key", () => {
    const { rec, id } = twoFounders();
    const pb = proposal(id, id, H0 + 10, {
      decision: "founder_remove",
      title: "Remove Ben",
      action: { type: "remove_founder", address: BEN.address },
    });
    const prop = asSigned(pb, [ADA], H0 + 12);
    // Ben moves his seat to a new key while the vote is open (Ada co-signs as registrar).
    const rekey = asSigned(
      {
        cohold: 1,
        type: "rekey",
        venture: id,
        prev: prop.id,
        height: H0 + 20,
        from: BEN.address,
        to: CY.address,
      },
      [ADA, BEN, CY],
      H0 + 21,
    );
    const y1 = asSigned(ballot(id, prop.id, ADA, "yes"), [ADA], H0 + 30);
    // Ben's snapshot votes follow him: after the rekey, his new key casts them.
    const y2 = asSigned(ballot(id, prop.id, CY, "yes"), [CY], H0 + 30);
    const t = { yes: 10_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
    const res = asSigned(
      resolution(id, rekey.id, H0 + 40, prop.id, [y1.id, y2.id], t, "consent"),
      [ADA],
      H0 + 41,
    );
    const s = fold([rec, prop, rekey, y1, y2, res], at(H0 + 50));
    assert.equal(s.issues.length, 0, JSON.stringify(s.issues));
    assert.equal(s.seats.find((x) => x.address === CY.address)?.status, "removed");
  });
});

void (null as unknown as SignedRecord);
