import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { sealBytes, sealGeometry } from "../lib/seal.ts";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const points = (d: string) =>
  [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test("a seal is a function of its hash: the same hash draws the same paths", () => {
  const h = hash("formation");
  assert.deepEqual(sealGeometry(h), sealGeometry(h));
  assert.deepEqual(sealGeometry(h.toUpperCase()), sealGeometry(h));
});

test("different hashes draw visibly different seals", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const g = sealGeometry(hash(`record ${String(i)}`));
    seen.add(JSON.stringify(g.bands.map((b) => [b.d.length, b.copies, b.turn])));
  }
  // Two hundred records, and no two share the shape of every band.
  assert.equal(seen.size, 200);
});

test("every curve stays inside the seal's 200 unit box, rim text included", () => {
  for (let i = 0; i < 100; i++) {
    const g = sealGeometry(hash(String(i)), 1);
    for (const b of g.bands)
      for (const [x, y] of points(b.d)) assert.ok(Math.hypot(x ?? 0, y ?? 0) < g.text - 2.5);
    assert.ok(Math.max(...g.rules) < 100);
  }
});

test("a small seal keeps two bands and no rim text", () => {
  const g = sealGeometry(hash("small"), 0.5, true);
  assert.equal(g.bands.length, 2);
  assert.equal(g.text, 0);
});

test("text that is not a hash still gives 32 bytes, the same each time", () => {
  assert.equal(sealBytes("demo-co").length, 32);
  assert.deepEqual(sealBytes("demo-co"), sealBytes("demo-co"));
  assert.notDeepEqual(sealBytes("demo-co"), sealBytes("demo-cp"));
});
