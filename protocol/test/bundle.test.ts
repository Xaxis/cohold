import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bundle, checkSignature, stampMessage, verifyBundle } from "../src/bundle.ts";
import { defaultCharter, defaultVesting } from "../src/defaults.ts";
import { explain, redline } from "../src/explain.ts";
import { fold } from "../src/fold.ts";
import { lint, lintGrants } from "../src/lint.ts";
import { BLOCKS_PER_YEAR } from "../src/vesting.ts";
import { ADA, BEN, CY, H0, issuance, SIGNED_AT, signed, twoFounders } from "./kit.ts";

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

test("the default charter explains every rule and lints clean once a host witnesses it", () => {
  const c = defaultCharter(BEN.address);
  const s = explain(c);
  assert.ok(s.length > 25);
  assert.ok(s.every((x) => x.text.length > 10 && !x.text.includes("undefined")));
  assert.match(
    s.find((x) => x.path === "witness")?.text ?? "",
    new RegExp(`witness, key ${BEN.address}`),
  );
  assert.deepEqual(
    lint(c).filter((f) => f.level !== "info"),
    [],
  );
  // With no witness, signing it needs the danger acknowledged.
  assert.deepEqual(
    lint(defaultCharter())
      .filter((f) => f.level !== "info")
      .map((f) => [f.level, f.code, f.path]),
    [["danger", "no_witness", "witness"]],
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

test("removal for cause that needs the founder's own consent is dangerous too", () => {
  const c = defaultCharter();
  c.decisions.founder_remove_cause = {
    by: "vote",
    threshold_bp: 5000,
    quorum_bp: 3334,
    founder_consent: true,
  };
  const f = lint(c).filter((x) => x.code === "removal_needs_consent");
  assert.deepEqual(
    f.map((x) => [x.level, x.path]),
    [["danger", "decisions.founder_remove_cause"]],
  );
});

test("vesting that starts long before the grant is pointed out with what it hands over", () => {
  const fair = issuance(ADA, 4_000_000, defaultVesting(H0 - 500));
  assert.deepEqual(lintGrants([fair], H0), [], "a few days back is normal");
  const back = issuance(BEN, 4_000_000, defaultVesting(H0 - 2 * BLOCKS_PER_YEAR));
  const [f] = lintGrants([fair, back], H0);
  assert.equal(f?.code, "vesting_backdated");
  assert.equal(f?.path, "issuances[1].vesting.start");
  assert.match(
    f?.text ?? "",
    /^Ben's vesting starts about 2 years before this record, so 2,000,000 of 4,000,000 shares are vested/,
  );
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
