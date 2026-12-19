import assert from "node:assert/strict";
import { test } from "node:test";
import { draftProblems, newDraft, slugify, TAGLINE_MAX } from "../lib/draft.ts";

/** The ventures table's own check (db/migrations/0001_init.sql). */
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

test("every venture name gives an address the ventures table accepts", () => {
  const names = [
    "Northern Lights Coffee Roasters Co", // cut at 32 lands on a dash
    "Acme Labs",
    "  --Acme--  ",
    "Ab",
    "A",
    "",
    "???",
    "東京ラボ",
    "Café Crème",
    "x".repeat(80),
    `${"ab-".repeat(20)}`,
    "Ørsted & Søn",
  ];
  for (const n of names) {
    const s = slugify(n);
    assert.match(s, SLUG, `${JSON.stringify(n)} gave ${s}`);
    // The form a clash falls back to (drafts.ts onFormed) must pass too.
    assert.match(`${s.slice(0, 27).replace(/-+$/, "")}-a1b2`, SLUG, n);
  }
  assert.equal(slugify("Northern Lights Coffee Roasters Co"), "northern-lights-coffee-roasters");
  assert.equal(slugify("Café Crème"), "cafe-creme");
  assert.equal(slugify("Ab"), "venture-ab");
});

test("a draft with a one line longer than the table holds can't be locked", () => {
  const d = newDraft({ person_id: "p_1", name: "Ada", address: null, witness: null });
  d.name = "Acme";
  d.tagline = "x".repeat(TAGLINE_MAX);
  assert.ok(!draftProblems(d).some((p) => p.includes("one line")));
  d.tagline = "x".repeat(TAGLINE_MAX + 1);
  assert.ok(draftProblems(d).includes(`Keep the one line to ${String(TAGLINE_MAX)} characters.`));
});
