import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCharter } from "@cohold/protocol";
import { dots, ruleCounts, ruleShort } from "../lib/votes.ts";

const d = defaultCharter().decisions;

test("a rule on a hundred votes: the smallest turnout, and the yes votes it then needs", () => {
  // More than two thirds of the votes cast, at least half taking part: 50 vote, 34 say yes.
  assert.deepEqual(ruleCounts(d.founder_remove), { cast: 50, yes: 34 });
  // More than half, at least 33.34% taking part: 34 vote (33 would fall short), 18 say yes.
  assert.deepEqual(ruleCounts(d.general), { cast: 34, yes: 18 });
  // More than three quarters, at least half.
  assert.deepEqual(ruleCounts(d.amend), { cast: 50, yes: 38 });
});

test("with no quorum every vote counts as cast; all-yes rules never ask for more than are cast", () => {
  assert.deepEqual(
    ruleCounts({ by: "vote", threshold_bp: 5000, quorum_bp: 0, founder_consent: false }),
    {
      cast: 100,
      yes: 51,
    },
  );
  assert.deepEqual(
    ruleCounts({ by: "vote", threshold_bp: 10_000, quorum_bp: 5000, founder_consent: false }),
    { cast: 50, yes: 50 },
  );
  assert.deepEqual(ruleCounts({ by: "founders" }), { cast: 100, yes: 100 });
});

test("a count becomes whole dots: never more than 100, and any part above zero shows", () => {
  assert.deepEqual(dots([10_000_000, 0, 0], 10_000_000), [100, 0, 0]);
  assert.deepEqual(dots([1, 0, 0], 1_000_000), [1, 0, 0]);
  const thirds = dots([333, 333, 334], 1000);
  assert.equal(
    thirds.reduce((a, b) => a + b, 0),
    100,
  );
  const partial = dots([6_000_000, 1_000_000, 0], 10_000_000);
  assert.deepEqual(partial, [60, 10, 0]);
  assert.deepEqual(dots([5, 5, 5], 0), [0, 0, 0]);
});

test("a rule's caption says its turnout and its yes share the way people say them", () => {
  const d = defaultCharter().decisions;
  assert.equal(ruleShort(d.general), "a third take part, over half say yes");
  assert.equal(ruleShort(d.founder_remove), "half take part, over two thirds say yes");
  assert.equal(ruleShort(d.amend), "half take part, over three quarters say yes");
  assert.equal(ruleShort({ by: "founders" }), "every founder agrees");
  assert.equal(
    ruleShort({ by: "vote", threshold_bp: 6000, quorum_bp: 0, founder_consent: true }),
    "any turnout, over 60% say yes, every founder agrees",
  );
});
