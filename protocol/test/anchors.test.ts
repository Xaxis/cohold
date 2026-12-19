/**
 * Block headers must carry real proof of work: a header source that lies has to mine to forge an
 * anchor. Fixtures are real mainnet headers.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hexToBytes } from "@noble/hashes/utils.js";
import {
  agreeingHeaders,
  otsAnchorCheck,
  powProblem,
  provenHeaders,
  targetOf,
} from "../src/anchors.ts";

// Block 900,000 (hash 0000...0538edbf...96968a), as two explorers serve it.
const B900K =
  "00a0ab20247d4d9f582f9750344cdf62c46d81d046be960340960100000000000000000070f96945530651135839d8adc3f40e595118ec74c7ad81a3d17bb022e554fb0c937f4268743702177ad05f92";
// The genesis block: real work, but at difficulty 1.
const GENESIS =
  "0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d1dac2b7c";

test("a real mainnet header passes", () => {
  assert.equal(powProblem(hexToBytes(B900K)), null);
});

test("changing one byte of the Merkle root breaks the work", () => {
  const h = hexToBytes(B900K);
  h[40] = (h[40] as number) ^ 1;
  assert.match(powProblem(h) ?? "", /does not meet its target/);
});

test("a header at an easy target is refused even with valid work", () => {
  assert.match(powProblem(hexToBytes(GENESIS)) ?? "", /too easy a target/);
});

test("compact bits decode to the target", () => {
  assert.equal(targetOf(0x1d00ffff), 0xffffn << 208n);
  assert.equal(targetOf(0x01003456), 0n);
  assert.equal(targetOf(0x01800000), 0n);
});

test("a wrapped source refuses a forged header and passes a real one", async () => {
  const forged = hexToBytes(B900K);
  forged[40] = (forged[40] as number) ^ 1;
  const source = provenHeaders({
    getHeaderAt: async (h) => (h === 900_000 ? hexToBytes(B900K) : h === 1 ? forged : null),
  });
  assert.equal((await source.getHeaderAt(900_000))?.length, 80);
  assert.equal(await source.getHeaderAt(2), null);
  await assert.rejects(source.getHeaderAt(1), /does not meet its target/);
});

test("two sources must return the same header for a height, or the lookup fails", async () => {
  const real = hexToBytes(B900K);
  const honest = { getHeaderAt: async (h: number) => (h === 900_000 ? real : null) };
  // A liar answers height 899,000 with block 900,000's real header, to move an anchor earlier.
  const liar = { getHeaderAt: async (h: number) => (h === 899_000 || h === 900_000 ? real : null) };
  const both = agreeingHeaders([honest, liar]);
  assert.equal((await both.getHeaderAt(900_000))?.length, 80);
  assert.equal(await both.getHeaderAt(899_000), null, "one source has no such block: not yet");
  const other = hexToBytes(GENESIS);
  const split = agreeingHeaders([honest, { getHeaderAt: async () => other }]);
  await assert.rejects(split.getHeaderAt(900_000), /disagree/);
});

test("a real proof anchors; the same proof for other bytes, or garbage, fails; an unseen block waits", async () => {
  const f = JSON.parse(readFileSync(new URL("./mainnet-anchor.json", import.meta.url), "utf8")) as {
    digest: string;
    height: number;
    proof: string;
    header: string;
  };
  const one = {
    getHeaderAt: async (h: number) => (h === f.height ? hexToBytes(f.header) : null),
  };
  const check = otsAnchorCheck(one);
  const real = await check(f.digest, { proof: f.proof, claimed_height: f.height });
  assert.equal(real.height, f.height);
  assert.equal(real.failed, undefined);
  // The proof walked from another digest ends at another Merkle root: the real header refutes it.
  const forged = await check("11".repeat(32), { proof: f.proof, claimed_height: f.height });
  assert.equal(forged.height, null);
  assert.equal(forged.failed, true);
  assert.match(forged.note, /doesn't match/);
  const junk = await check(f.digest, { proof: "AAAA", claimed_height: null });
  assert.equal(junk.failed, true);
  // A block these headers don't have yet: waiting, not a failure.
  const unseen = await otsAnchorCheck({ getHeaderAt: async () => null })(f.digest, {
    proof: f.proof,
    claimed_height: f.height,
  });
  assert.equal(unseen.failed, undefined);
  assert.match(unseen.note, /not in the headers yet/);
});
