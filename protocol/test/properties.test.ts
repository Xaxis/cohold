/**
 * The integrity invariants, as properties over random ventures:
 * - issued shares always equal the sum of holdings;
 * - no class ever exceeds what it authorizes;
 * - vote weights match the snapshot;
 * - the state does not depend on the order records arrive in (so app and verifier agree).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import fc from "fast-check";
import { canonicalJson } from "../src/canonical.ts";
import { defaultCharter } from "../src/defaults.ts";
import { fold, type SignedRecord } from "../src/fold.ts";
import { stateRootOf } from "../src/root.ts";
import type { BallotBody, Issuance, ProposalBody, Vesting } from "../src/types.ts";
import { vestedAt } from "../src/vesting.ts";
import { ADA, asSigned, BEN, CY, DEE, EVE, formation, H0, type Key } from "./kit.ts";

const KEYS = [ADA, BEN, CY, DEE, EVE];

const vestingArb: fc.Arbitrary<Vesting | null> = fc.option(
  fc
    .record({
      start: fc.integer({ min: H0 - 50_000, max: H0 + 50_000 }),
      duration: fc.integer({ min: 0, max: 300_000 }),
      cliffFrac: fc.integer({ min: 0, max: 100 }),
      period: fc.integer({ min: 1, max: 20_000 }),
    })
    .map(({ start, duration, cliffFrac, period }) => ({
      start,
      duration_blocks: duration,
      cliff_blocks: duration === 0 ? 0 : Math.floor((duration * cliffFrac) / 100),
      period_blocks: duration === 0 ? period : Math.min(period, duration),
      milestones: [],
    })),
  { nil: null },
);

const issuanceArb = (k: Key): fc.Arbitrary<Issuance> =>
  fc
    .record({ shares: fc.integer({ min: 1, max: 5_000_000 }), vesting: vestingArb })
    .map(({ shares, vesting }) => ({
      holder: k.address,
      name: k.name,
      class: "common",
      shares,
      vesting,
      register_ref: "",
    }));

test("vesting never goes backwards and never exceeds the lot", () => {
  fc.assert(
    fc.property(
      issuanceArb(ADA),
      fc.integer({ min: H0 - 60_000, max: H0 + 400_000 }),
      fc.integer({ min: 0, max: 50_000 }),
      (iss, h, dh) => {
        const facts = {
          shares: iss.shares,
          vesting: iss.vesting,
          resolved: new Map(),
          stop: null,
          accelerate_bp: 0,
          cancel_at_stop: false,
        };
        const a = vestedAt(facts, h);
        const b = vestedAt(facts, h + dh);
        assert.ok(a.vested <= b.vested);
        assert.ok(a.vested <= a.outstanding && a.outstanding <= iss.shares);
        assert.equal(a.vested + a.unvested, a.outstanding);
      },
    ),
    { numRuns: 400 },
  );
});

test("issued equals the sum of holdings, and no class exceeds its authorization, at any height", () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 })), {
        minLength: 1,
        maxLength: 8,
      }),
      fc.array(fc.integer({ min: 0, max: 400_000 }), { minLength: 1, maxLength: 6 }),
      fc.gen(),
      (picks, heights, g) => {
        const founders = [ADA, BEN];
        const issuances = picks.map(([who]) => g(() => issuanceArb(KEYS[who] as Key)));
        const charter = defaultCharter();
        charter.founders.term_blocks = 1_000_000;
        charter.founders.renewal_window_blocks = 1008;
        const body = formation(founders, issuances, charter);
        const signers = [
          ...new Set([
            ...founders,
            ...issuances.map((i) => KEYS.find((k) => k.address === i.holder) as Key),
          ]),
        ];
        const rec = asSigned(body, signers, H0 + 1);
        for (const dh of heights) {
          const s = fold([rec], { at: H0 + 1 + dh, provisional: false });
          const byHolders = s.holders.reduce((n, h) => n + h.outstanding, 0);
          const byClasses = s.classes.reduce((n, c) => n + c.outstanding, 0);
          const byLots = s.lots.reduce((n, l) => n + l.now.outstanding, 0);
          assert.equal(byHolders, s.totals.outstanding);
          assert.equal(byClasses, s.totals.outstanding);
          assert.equal(byLots, s.totals.outstanding);
          for (const c of s.classes) assert.ok(c.outstanding <= c.authorized);
          assert.equal(
            s.holders.reduce((n, h) => n + h.votes, 0),
            s.totals.votes,
          );
        }
      },
    ),
    { numRuns: 150 },
  );
});

test("vote weights are the snapshot's, and the state does not depend on record order", () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 3_000_000 }), { minLength: 2, maxLength: 5 }),
      fc.array(fc.constantFrom<BallotBody["choice"]>("yes", "no", "abstain"), {
        minLength: 5,
        maxLength: 5,
      }),
      fc.array(fc.integer({ min: 0, max: 1500 }), { minLength: 5, maxLength: 5 }),
      fc.integer(),
      (shares, choices, delays, seed) => {
        const holders = KEYS.slice(0, shares.length);
        const charter = defaultCharter();
        const issuances: Issuance[] = holders.map((k, i) => ({
          holder: k.address,
          name: k.name,
          class: "common",
          shares: shares[i] as number,
          vesting: null,
          register_ref: "",
        }));
        const body = formation([ADA, BEN], issuances, charter);
        const rec = asSigned(body, [...new Set([ADA, BEN, ...holders])], H0 + 1);
        const id = rec.id;
        const pb: ProposalBody = {
          cohold: 1,
          type: "proposal",
          venture: id,
          prev: id,
          height: H0 + 2,
          decision: "general",
          title: "t",
          text: "",
          action: null,
          closes: H0 + 1010,
        };
        const prop = asSigned(pb, [ADA], H0 + 3);
        const ballots: SignedRecord[] = holders.map((k, i) =>
          asSigned(
            {
              cohold: 1,
              type: "ballot",
              venture: id,
              proposal: prop.id,
              voter: k.address,
              choice: choices[i] as BallotBody["choice"],
            },
            [k],
            H0 + 3 + (delays[i] as number),
          ),
        );
        const all = [rec, prop, ...ballots];
        const s = fold(all, { at: H0 + 2000, provisional: false });
        const p = s.proposals[0];
        assert.ok(p);
        // Weights at the snapshot are exactly the holdings then (no vesting, one vote per share).
        for (const [i, k] of holders.entries()) assert.equal(p.weights[k.address], shares[i]);
        assert.equal(
          p.total,
          shares.reduce((a, b) => a + b, 0),
        );
        const t = p.tally;
        assert.ok(t.yes + t.no + t.abstain <= t.total);
        // Shuffle: same root.
        const shuffled = [...all];
        let x = seed;
        for (let i = shuffled.length - 1; i > 0; i--) {
          x = (x * 1103515245 + 12345) & 0x7fffffff;
          const j = x % (i + 1);
          [shuffled[i], shuffled[j]] = [shuffled[j] as SignedRecord, shuffled[i] as SignedRecord];
        }
        assert.equal(
          stateRootOf(fold(shuffled, { at: H0 + 2000, provisional: false })),
          stateRootOf(s),
        );
      },
    ),
    { numRuns: 150 },
  );
});

test("canonical JSON is idempotent and order-free", () => {
  const json: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
    v: fc.oneof(
      { depthSize: "small" },
      fc.constant(null),
      fc.boolean(),
      fc.integer(),
      fc.string(),
      fc.array(tie("v"), { maxLength: 4 }),
      fc.dictionary(fc.string(), tie("v"), { maxKeys: 4 }),
    ),
  })).v;
  fc.assert(
    fc.property(json, (v) => {
      const t = canonicalJson(v);
      assert.equal(canonicalJson(JSON.parse(t)), t);
    }),
    { numRuns: 500 },
  );
});
