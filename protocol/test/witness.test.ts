/**
 * The publication witness (DECISIONS D16, REGISTER.md section 15): records kept private and
 * revealed later take effect late, so they cannot rewrite what others already built on.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultCharter } from "../src/defaults.ts";
import { fold, type SignedRecord } from "../src/fold.ts";
import { ParseError, parseBody, parseCharter } from "../src/parse.ts";
import type {
  Address,
  BallotBody,
  CheckpointBody,
  ProposalBody,
  RecordId,
  ResolutionBody,
  Tally,
} from "../src/types.ts";
import { ADA, asSigned, BEN, H0, type Key, key, twoFounders } from "./kit.ts";

const WIT = key("Witness", 9);
const witnessed = () => defaultCharter(WIT.address);
const at = (h: number, provisional = false) => ({ at: h, provisional });
const CLOSES = H0 + 1018;

function prop(v: RecordId, prev: RecordId, height: number, by = "roadmap"): ProposalBody {
  return {
    cohold: 1,
    type: "proposal",
    venture: v,
    prev,
    height,
    decision: "general",
    title: `Adopt the ${by}`,
    text: "",
    action: null,
    closes: height + 1008,
  };
}

function bal(v: RecordId, p: RecordId, k: Key, choice: BallotBody["choice"]): BallotBody {
  return { cohold: 1, type: "ballot", venture: v, proposal: p, voter: k.address, choice };
}

function res(
  v: RecordId,
  prev: RecordId,
  height: number,
  p: RecordId,
  ballots: SignedRecord[],
  tally: Tally,
): ResolutionBody {
  return {
    cohold: 1,
    type: "resolution",
    venture: v,
    prev,
    height,
    proposal: p,
    basis: "deadline",
    ballots: ballots.map((b) => b.id).sort(),
    tally,
  };
}

/** Every signature on these records, as a checkpoint lists them. */
const sigsOf = (...rs: SignedRecord[]) =>
  rs.flatMap((r) => [...r.signatures.keys()].map((a) => `${r.id}:${a}`)).sort();

function cp(
  v: RecordId,
  prev: SignedRecord | null,
  height: number,
  seen: SignedRecord[],
): CheckpointBody {
  return {
    cohold: 1,
    type: "checkpoint",
    venture: v,
    prev: prev?.id ?? null,
    height,
    seen: sigsOf(...seen),
  };
}

/** A checkpoint signed by the witness and anchored where it says. */
const byWitness = (b: CheckpointBody, anchor: number | null = b.height) =>
  asSigned(b, [WIT], anchor);

/**
 * The T5 ballot rollback. Ada votes yes, the vote closes and a deadline resolution records it as
 * passed. Ben had signed a "no" ballot and anchored it before the close, but kept it to himself;
 * revealed afterwards, it was "on time", so the resolution's ballot list is incomplete.
 */
function rollback(charter = defaultCharter()) {
  const { rec, id } = twoFounders(charter);
  const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
  const yes = asSigned(bal(id, p.id, ADA, "yes"), [ADA], H0 + 20);
  const hidden = asSigned(bal(id, p.id, BEN, "no"), [BEN], H0 + 30);
  const T = { yes: 6_000_000, no: 0, abstain: 0, total: 10_000_000, passed: true };
  const r = asSigned(res(id, p.id, CLOSES + 1, p.id, [yes], T), [ADA], CLOSES + 1);
  return { rec, id, p, yes, hidden, r };
}

describe("publication witness (D16)", () => {
  test("without a witness, a ballot kept private and revealed late undoes a resolved vote", () => {
    const { rec, p, yes, hidden, r } = rollback();
    const before = fold([rec, p, yes, r], at(CLOSES + 100));
    assert.equal(before.proposals[0]?.status, "resolved");
    const after = fold([rec, p, yes, r, hidden], at(CLOSES + 100));
    assert.notEqual(after.proposals[0]?.status, "resolved");
    assert.ok(after.issues.some((i) => i.record === r.id));
  });

  test("with a witness, the same ballot counts only from when it was published: too late", () => {
    const { rec, id, p, yes, hidden, r } = rollback(witnessed());
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const c2 = byWitness(cp(id, c1, H0 + 11, [p]));
    const c3 = byWitness(cp(id, c2, H0 + 21, [yes]));
    const c4 = byWitness(cp(id, c3, CLOSES + 2, [r]));
    // Ben reveals his ballot after the resolution; the witness lists it when it sees it.
    const c5 = byWitness(cp(id, c4, CLOSES + 50, [hidden]));
    const records = [rec, p, yes, r, hidden, c1, c2, c3, c4, c5];
    const s = fold(records, at(CLOSES + 100));
    assert.equal(s.proposals[0]?.status, "resolved");
    assert.equal(s.proposals[0]?.passed, true);
    assert.deepEqual(s.issues, []);
    const late = s.proposals[0]?.ballots.find((b) => b.id === hidden.id);
    assert.equal(late?.anchored, CLOSES + 50);
    assert.equal(late?.counted, false);
    assert.deepEqual(
      [
        s.witness?.checkpoints,
        s.witness?.last,
        s.witness?.silent_from,
        s.witness?.waiting,
        s.witness?.unpublished,
      ],
      [5, CLOSES + 50, null, 0, 0],
    );
    // The same answer whatever order the records arrive in.
    assert.deepEqual(fold([...records].reverse(), at(CLOSES + 100)), s);
  });

  test("a witness that lists a signature it keeps hidden shows as unpublished until it is shown", () => {
    // The trust the witness needs: it must publish what it lists. If it colludes with Ben and lists
    // his hidden ballot early, the ballot counts from that listing once shown. While it is hidden,
    // every fold shows the listing it cannot match.
    const { rec, id, p, yes, hidden, r } = rollback(witnessed());
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const c2 = byWitness(cp(id, c1, H0 + 11, [p]));
    const c3 = byWitness(cp(id, c2, H0 + 31, [yes, hidden]));
    const c4 = byWitness(cp(id, c3, CLOSES + 2, [r]));
    const shown = [rec, p, yes, r, c1, c2, c3, c4];
    assert.equal(fold(shown, at(CLOSES + 100)).witness?.unpublished, 1);
    const after = fold([...shown, hidden], at(CLOSES + 100));
    assert.equal(after.witness?.unpublished, 0);
    assert.notEqual(after.proposals[0]?.status, "resolved");
  });

  test("a register entry kept private and revealed late does not take the slot it was signed for", () => {
    const { rec, id } = twoFounders(witnessed());
    const published = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    // Ben signs a rival entry on the same head and anchors it first, in private.
    const rival = asSigned(prop(id, id, H0 + 5, "rival plan"), [BEN], H0 + 5);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const c2 = byWitness(cp(id, c1, H0 + 11, [published]));
    const c3 = byWitness(cp(id, c2, H0 + 300, [rival]));
    const s = fold([rec, published, rival, c1, c2, c3], at(H0 + 400));
    assert.equal(s.head, published.id);
    assert.deepEqual(
      s.entries.map((e) => [e.id, e.status, e.effective]),
      [
        [id, "applied", H0 + 2],
        [published.id, "applied", H0 + 11],
        // An orphaned entry never takes effect, so it has no effective height.
        [rival.id, "orphaned", null],
      ],
    );
    // Without the witness's checkpoints, its earlier anchor would win.
    const { rec: rec1, id: id1 } = twoFounders();
    const pub1 = asSigned(prop(id1, id1, H0 + 10), [ADA], H0 + 10);
    const rival1 = asSigned(prop(id1, id1, H0 + 5, "rival plan"), [BEN], H0 + 5);
    assert.equal(fold([rec1, pub1, rival1], at(H0 + 400)).head, rival1.id);
  });

  test("a signature counts from the later of its anchor and the checkpoint that lists it", () => {
    const { rec, id } = twoFounders(witnessed());
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const c2 = byWitness(cp(id, c1, H0 + 40, [p]));
    const early = fold([rec, p, c1, c2], at(H0 + 30));
    assert.equal(early.head, id);
    assert.equal(early.witness?.waiting, 1);
    const s = fold([rec, p, c1, c2], at(H0 + 50));
    assert.equal(s.entries[1]?.effective, H0 + 40);
    assert.equal(s.proposals[0]?.opened, H0 + 40);
    // A provisional fold counts the unlisted signature as pending, at its declared height.
    const now = fold([rec, p, c1], at(H0 + 30, true));
    assert.deepEqual([now.entries[1]?.status, now.entries[1]?.provisional], ["applied", true]);
  });

  test("a checkpoint whose proof never completes delays its listings, and the chain goes on", () => {
    const { rec, id } = twoFounders(witnessed());
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const stuck = byWitness(cp(id, c1, H0 + 11, [p]), null);
    // The next checkpoint names the stuck one, so its anchor proves the stuck one existed by then.
    const c3 = byWitness(cp(id, stuck, H0 + 60, []));
    const s = fold([rec, p, c1, stuck, c3], at(H0 + 100));
    assert.deepEqual(
      [s.entries[1]?.status, s.entries[1]?.effective, s.witness?.checkpoints, s.witness?.last],
      ["applied", H0 + 60, 3, H0 + 60],
    );
    // Before that anchor, the proposal waits.
    assert.equal(fold([rec, p, c1, stuck, c3], at(H0 + 50)).witness?.waiting, 1);
  });

  test("a checkpoint counts from its anchor, whatever height it declares", () => {
    const { rec, id } = twoFounders(witnessed());
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    // The host read a tip too high: the checkpoint declares H0 + 50 but Bitcoin anchored it at 40.
    const c2 = byWitness(cp(id, c1, H0 + 50, [p]), H0 + 40);
    const s = fold([rec, p, c1, c2], at(H0 + 100));
    assert.deepEqual([s.entries[1]?.effective, s.issues], [H0 + 40, []]);
  });

  test("the formation itself waits for the witness", () => {
    const { rec } = twoFounders(witnessed());
    const s = fold([rec], at(H0 + 100));
    assert.equal(s.entries[0]?.status, "pending");
    assert.equal(s.holders.length, 0);
  });

  test("a silent witness stops counting, and never lets a record count from before that", () => {
    const { rec, id } = twoFounders(witnessed());
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const p = asSigned(prop(id, id, H0 + 500), [ADA], H0 + 500);
    // Within the grace, an unlisted signature waits.
    const quiet = fold([rec, p, c1], at(H0 + 900));
    assert.deepEqual(
      [quiet.head, quiet.witness?.waiting, quiet.witness?.silent_from],
      [id, 1, null],
    );
    // Past it, the witness no longer counts: the proposal counts from when the silence ran out.
    const after = fold([rec, p, c1], at(H0 + 1100));
    assert.equal(after.witness?.silent_from, H0 + 2 + 1008);
    assert.equal(after.entries[1]?.effective, H0 + 1010);
    // A checkpoint the witness signs after its silence changes nothing.
    const c2 = byWitness(cp(id, c1, H0 + 1200, [p]));
    assert.deepEqual(
      fold([rec, p, c1, c2], at(H0 + 1300)).entries,
      fold([rec, p, c1], at(H0 + 1300)).entries,
    );
    // A provisional fold, which may look years ahead, never judges silence.
    const ahead = fold([rec, p, c1], at(H0 + 50_000, true));
    assert.equal(ahead.witness?.silent_from, null);
    assert.equal(ahead.entries[1]?.effective, H0 + 500);
  });

  test("a witness that never checkpoints is silent from formation plus its grace", () => {
    const { rec } = twoFounders(witnessed());
    const s = fold([rec], at(H0 + 1100));
    assert.deepEqual([s.witness?.silent_from, s.entries[0]?.effective], [H0 + 1008, H0 + 1008]);
  });

  test("two checkpoints after the same one prove equivocation: the earliest counts", () => {
    const { rec, id } = twoFounders(witnessed());
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const honest = byWitness(cp(id, c1, H0 + 20, []));
    const forged = byWitness(cp(id, c1, H0 + 30, [p]));
    const s = fold([rec, p, c1, honest, forged], at(H0 + 100));
    assert.equal(s.head, id);
    assert.deepEqual(
      s.issues.map((i) => [i.record, i.type]),
      [[forged.id, "checkpoint"]],
    );
    assert.match(s.issues[0]?.reason ?? "", /equivocated/);
  });

  test("checkpoints from anyone else, or for another venture, have no effect", () => {
    const { rec, id } = twoFounders(witnessed());
    const p = asSigned(prop(id, id, H0 + 10), [ADA], H0 + 10);
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const impostor = asSigned(cp(id, c1, H0 + 11, [p]), [ADA], H0 + 11);
    const elsewhere = byWitness(cp("ab".repeat(32), null, H0 + 11, [p]));
    const s = fold([rec, p, c1, impostor, elsewhere], at(H0 + 100));
    assert.equal(s.head, id);
    assert.deepEqual(
      // Issues are listed in record id order.
      s.issues.map((i) => [i.record, i.reason]),
      [
        [impostor.id, "not signed by the venture's witness"],
        [elsewhere.id, "belongs to another venture"],
      ].sort(([x], [y]) => ((x as string) < (y as string) ? -1 : 1)),
    );
    // A venture that names no witness ignores checkpoints, and says so.
    const plain = twoFounders();
    const stray = byWitness(cp(plain.id, null, H0 + 2, [plain.rec]));
    const t = fold([plain.rec, stray], at(H0 + 100));
    assert.deepEqual(t.issues, [
      { record: stray.id, type: "checkpoint", reason: "this venture names no witness" },
    ]);
    assert.equal(t.witness, null);
  });

  test("an amendment cannot change the witness", () => {
    const { rec, id } = twoFounders(witnessed());
    const next = { ...witnessed(), version: 2, witness: null };
    const amend = asSigned(
      {
        ...prop(id, id, H0 + 10),
        decision: "amend",
        action: { type: "amend", charter: next },
      } as ProposalBody,
      [ADA],
      H0 + 10,
    );
    const c1 = byWitness(cp(id, null, H0 + 2, [rec]));
    const c2 = byWitness(cp(id, c1, H0 + 11, [amend]));
    const s = fold([rec, amend, c1, c2], at(H0 + 100));
    assert.equal(s.entries[1]?.status, "rejected");
    assert.equal(
      s.entries[1]?.reason,
      "the witness is fixed for the venture's life and cannot be amended",
    );
  });

  test("the charter must say whether it has a witness, and a checkpoint must be well formed", () => {
    const { witness: _, ...without } = witnessed();
    assert.throws(() => parseCharter(without), /charter\.witness: missing/);
    assert.throws(
      () => parseCharter({ ...witnessed(), witness: { address: WIT.address, grace_blocks: 143 } }),
      ParseError,
    );
    const { rec, id } = twoFounders(witnessed());
    const ok = cp(id, null, H0 + 2, [rec]);
    assert.deepEqual(parseBody(ok), ok);
    assert.throws(
      () => parseBody({ ...ok, seen: [...ok.seen].reverse() }),
      /must be sorted and listed once/,
    );
    assert.throws(() => parseBody({ ...ok, seen: ["nope"] }), /<record id>:<address>/);
    const bad: Address = `${id}:bc1qnotanaddress`;
    assert.throws(() => parseBody({ ...ok, seen: [bad] }), ParseError);
  });
});
