import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bundle, checkSignature, stampMessage, verifyBundle } from "../src/bundle.ts";
import { defaultCharter } from "../src/defaults.ts";
import { explain, redline } from "../src/explain.ts";
import { fold } from "../src/fold.ts";
import { lint } from "../src/lint.ts";
import { ADA, BEN, CY, SIGNED_AT, signed, twoFounders } from "./kit.ts";

test("a record's stamps verify, and tampering with one byte breaks them", async () => {
  const { body } = twoFounders();
  const r = await signed(body, [ADA, BEN], null);
  for (const env of r.stamps) {
    const ok = await checkSignature(body, env);
    assert.equal(ok.ok, true);
  }
  const tampered = { ...body, name: "Acme Labs!" };
  const bad = await checkSignature(tampered, r.stamps[0] as (typeof r.stamps)[number]);
  assert.equal(bad.ok, false);
});

test("the message shown before signing is the one the stamp id commits to", async () => {
  const { body } = twoFounders();
  const r = await signed(body, [ADA], null);
  const shown = stampMessage(body, ADA.address, SIGNED_AT);
  assert.equal(shown.id, r.stamps[0]?.id);
  assert.match(shown.message, /^oc-stamp:v1\naddress: bc1p/);
});

test("a bundle verifies end to end, and a forged signer is refused", async () => {
  const { body } = twoFounders();
  const r = await signed(body, [ADA, BEN], null);
  const bundle: Bundle = {
    cohold_bundle: 1,
    venture: r.id,
    written_at_height: 0,
    records: [{ body, stamps: r.stamps }],
    anchors: {},
  };
  const rep = await verifyBundle(JSON.parse(JSON.stringify(bundle)));
  assert.deepEqual(rep.problems, []);
  const s = fold(rep.records, { at: 1_000_000, provisional: true });
  assert.equal(s.holders.length, 2);

  // Cy re-labels Ada's stamp as their own: the BIP-322 check fails.
  const forged = structuredClone(r.stamps[0]);
  if (!forged) throw new Error("no stamp");
  forged.signer.address = CY.address;
  forged.sig.pubkey = CY.address;
  const rep2 = await verifyBundle({
    ...bundle,
    records: [{ body, stamps: [forged, r.stamps[1]] }],
  });
  assert.equal(rep2.problems.length, 1);
  assert.throws(() => fold(rep2.records, { at: 1_000_000, provisional: true }), /not signed by/);
});

test("the default charter explains every rule and lints clean", () => {
  const c = defaultCharter();
  const s = explain(c);
  assert.ok(s.length > 25);
  assert.ok(s.every((x) => x.text.length > 10 && !x.text.includes("undefined")));
  assert.deepEqual(
    lint(c).filter((f) => f.level !== "info"),
    [],
  );
});

test("lint finds entrenchment against the real cap table", () => {
  const c = defaultCharter();
  const f = lint(c, { founderVotes: 8_000_000, totalVotes: 10_000_000, founders: 2, holders: 5 });
  assert.ok(f.some((x) => x.code === "entrenched"));
  const bad = defaultCharter();
  bad.decisions.amend = { by: "founders" };
  bad.classes[0] = {
    id: "b",
    name: "Class B",
    authorized: 1000,
    votes_per_share: 10,
    sunset: null,
    liquidation_rank: 0,
  };
  const codes = lint(bad).map((x) => x.code);
  assert.ok(codes.includes("amend_by_founders"));
  assert.ok(codes.includes("supervote_forever"));
});

test("a redline shows exactly the sentences that changed", () => {
  const a = defaultCharter();
  const b = defaultCharter();
  b.version = 2;
  b.decisions.founder_remove = {
    by: "vote",
    threshold_bp: 5000,
    quorum_bp: 5000,
    founder_consent: false,
  };
  const changed = redline(a, b).filter((r) => r.kind !== "same");
  assert.equal(changed.length, 1);
  assert.equal(changed[0]?.path, "decisions.founder_remove");
});
