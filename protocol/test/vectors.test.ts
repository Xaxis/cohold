/**
 * Re-checks every file in protocol/vectors/ against the implementation. Nothing is regenerated
 * here: a vector that stops matching means behaviour changed. If the change is intended, it is a
 * protocol version change; rewrite the vectors with `node protocol/scripts/vectors.ts`.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { hexToBytes } from "@noble/hashes/utils.js";
import { addressFromPrivateKey, canonicalSignature, signMessage } from "@orangecheck/bip322";
import { verifiedAnchor } from "@orangecheck/stamp-ots";
import { jsValue } from "../scripts/vectors.ts";
import { otsAnchorCheck } from "../src/anchors.ts";
import {
  type Bundle,
  checkSignature,
  type StampEnvelope,
  signRecord,
  stampMessage,
  verifyBundle,
} from "../src/bundle.ts";
import { CanonicalError, canonicalJson, isCanonicalText, sha256Hex } from "../src/canonical.ts";
import { explain, redline } from "../src/explain.ts";
import { count, FoldError, fold, type SignedRecord } from "../src/fold.ts";
import { type LintContext, lint } from "../src/lint.ts";
import { address, ParseError, parseBody, parseCharter, parseIssuance } from "../src/parse.ts";
import { recordId, recordText, signatureDigest } from "../src/records.ts";
import { stateRootOf, summarize } from "../src/root.ts";
import type {
  BallotBody,
  Charter,
  DecisionRule,
  RecordBody,
  Tally,
  Vesting,
} from "../src/types.ts";
import { nextVestingHeight, vestedAt } from "../src/vesting.ts";

const DIR = new URL("../vectors/", import.meta.url);
const FILES = [
  "canonical",
  "charter",
  "count",
  "parse",
  "records",
  "refusals",
  "rules",
  "seats",
  "stamps",
  "venture",
  "vesting",
  "witness",
];
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`${name}.json`, DIR), "utf8")) as T;

/** Every key in `expected` must be in `actual` with an equal value; arrays match in full length. */
function subset(actual: unknown, expected: unknown, path = "state"): void {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: expected an array`);
    assert.equal(actual.length, expected.length, `${path}: length`);
    expected.forEach((e, i) => {
      subset(actual[i], e, `${path}[${String(i)}]`);
    });
    return;
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object", `${path}: expected an object`);
    for (const [k, v] of Object.entries(expected)) {
      subset((actual as Record<string, unknown>)[k], v, `${path}.${k}`);
    }
    return;
  }
  assert.equal(actual, expected, path);
}

test("the vector files are exactly the known set", () => {
  const found = readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .sort();
  assert.deepEqual(found, FILES);
  for (const f of FILES) {
    const v = load<{ cohold_vectors: number; file: string }>(f);
    assert.equal(v.cohold_vectors, 1, f);
    assert.equal(v.file, f);
  }
});

describe("canonical.json", () => {
  const v = load<{
    cases: {
      name: string;
      input: string;
      canonical: string | null;
      error: string | null;
      input_is_canonical: boolean;
    }[];
    js_only: { value: string; canonical: string | null; error: string | null }[];
  }>("canonical");

  test("JSON text cases", () => {
    for (const c of v.cases) {
      const value: unknown = JSON.parse(c.input);
      if (c.canonical === null) {
        assert.throws(
          () => canonicalJson(value),
          (e) => e instanceof CanonicalError && e.message === c.error,
          c.name,
        );
      } else {
        assert.equal(canonicalJson(value), c.canonical, c.name);
        assert.ok(isCanonicalText(c.canonical), c.name);
      }
      assert.equal(isCanonicalText(c.input), c.input_is_canonical, c.name);
    }
  });

  test("values only JavaScript can pass", () => {
    for (const c of v.js_only) {
      if (c.canonical === null) {
        assert.throws(
          () => canonicalJson(jsValue(c.value)),
          (e) => e instanceof CanonicalError && e.message === c.error,
          c.value,
        );
      } else assert.equal(canonicalJson(jsValue(c.value)), c.canonical, c.value);
    }
  });
});

interface RecordCase {
  name: string;
  type: string;
  body: RecordBody;
  text: string;
  id: string;
}

test("records.json: bytes are canonical JSON and one LF, ids their SHA-256", () => {
  const v = load<{ cases: RecordCase[] }>("records");
  const types = new Set(v.cases.map((c) => c.type));
  for (const t of [
    "formation",
    "issue",
    "proposal",
    "resolution",
    "milestone",
    "rekey",
    "resign",
    "ballot",
    "update",
  ])
    assert.ok(types.has(t), `no ${t} record`);
  for (const c of v.cases) {
    const parsed = parseBody(c.body);
    assert.equal(canonicalJson(parsed), canonicalJson(c.body), c.name);
    assert.equal(recordText(parsed), c.text, c.name);
    assert.equal(c.text, `${canonicalJson(c.body)}\n`, c.name);
    assert.ok(isCanonicalText(c.text.slice(0, -1)), c.name);
    assert.equal(recordId(parsed), c.id, c.name);
    assert.equal(sha256Hex(c.text), c.id, c.name);
  }
});

describe("parse.json", () => {
  const records = new Map(load<{ cases: RecordCase[] }>("records").cases.map((c) => [c.name, c]));
  const v = load<{
    cases: {
      name: string;
      base: string;
      path: (string | number)[];
      drop: boolean;
      value?: unknown;
      error_path: string;
      error: string;
    }[];
    addresses: { name: string; address: unknown; accepted: boolean; error: string | null }[];
  }>("parse");

  test("refused bodies", () => {
    for (const c of v.cases) {
      const base = records.get(c.base);
      assert.ok(base, `${c.name}: no base ${c.base}`);
      const body = structuredClone(base.body) as unknown as Record<string | number, unknown>;
      let o = body;
      for (const k of c.path.slice(0, -1)) o = o[k] as Record<string | number, unknown>;
      const last = c.path[c.path.length - 1] as string | number;
      if (c.drop) delete o[last];
      else o[last] = c.value;
      assert.throws(
        () => parseBody(body),
        (e) => e instanceof ParseError && e.path === c.error_path && e.message === c.error,
        c.name,
      );
    }
  });

  test("addresses", () => {
    for (const c of v.addresses) {
      if (c.accepted) assert.equal(address(c.address, "address"), c.address, c.name);
      else
        assert.throws(
          () => address(c.address, "address"),
          (e) => e instanceof ParseError && e.message === c.error,
          c.name,
        );
    }
  });
});

describe("stamps.json", () => {
  interface Sig {
    signer: string;
    address: string;
    signed_at: string;
    message: string;
    stamp_id: string;
    envelope: StampEnvelope;
    canonical_sig: string;
    digest: string;
  }
  const v = load<{
    keys: { name: string; priv: string; type: "p2tr" | "p2wpkh"; address: string }[];
    record: { body: RecordBody; text: string; id: string };
    signatures: Sig[];
    p2wpkh: Sig & { record: { body: RecordBody; text: string; id: string } };
    encodings: { name: string; value: string; canonical: string; digest: string }[];
    refusals: { name: string; body: RecordBody; envelope: StampEnvelope; reason: string }[];
  }>("stamps");
  const keys = new Map(v.keys.map((k) => [k.name, k]));
  const zero = new Uint8Array(32);

  test("the test keys derive their addresses", () => {
    for (const k of v.keys) assert.equal(addressFromPrivateKey(k.priv, k.type), k.address, k.name);
  });

  const checkSig = async (body: RecordBody, s: Sig) => {
    const k = keys.get(s.signer);
    assert.ok(k);
    assert.deepEqual(stampMessage(body, s.address, s.signed_at), {
      message: s.message,
      id: s.stamp_id,
    });
    assert.equal(sha256Hex(s.message), s.stamp_id);
    const again = await signRecord(
      body,
      {
        address: k.address,
        signMessage: async (m) => signMessage(k.address, m, k.priv, { auxRand: zero }),
      },
      s.signed_at,
    );
    assert.deepEqual(again, s.envelope, `${s.signer}: signing is deterministic`);
    const c = await checkSignature(body, s.envelope);
    assert.ok(c.ok, s.signer);
    assert.equal(c.sig.digest, s.digest);
    assert.equal(canonicalSignature(s.envelope.sig.value), s.canonical_sig);
    assert.equal(signatureDigest(s.stamp_id, s.canonical_sig), s.digest);
  };

  test("each signature re-signs to the same envelope, verifies and has its digest", async () => {
    assert.equal(recordText(v.record.body), v.record.text);
    assert.equal(recordId(v.record.body), v.record.id);
    for (const s of v.signatures) await checkSig(v.record.body, s);
    assert.equal(recordId(v.p2wpkh.record.body), v.p2wpkh.record.id);
    await checkSig(v.p2wpkh.record.body, v.p2wpkh);
  });

  test("other spellings of a signature verify to the same digest", async () => {
    const first = v.signatures[0] as Sig;
    for (const e of v.encodings) {
      assert.equal(canonicalSignature(e.value), e.canonical, e.name);
      assert.equal(e.canonical, first.canonical_sig, e.name);
      const env = { ...first.envelope, sig: { ...first.envelope.sig, value: e.value } };
      const c = await checkSignature(v.record.body, env);
      assert.ok(c.ok, e.name);
      assert.equal(c.sig.digest, e.digest, e.name);
      assert.equal(e.digest, first.digest, e.name);
    }
  });

  test("refused stamps", async () => {
    for (const r of v.refusals) {
      const c = await checkSignature(r.body, r.envelope);
      assert.deepEqual(c, { ok: false, reason: r.reason }, r.name);
    }
  });
});

test("vesting.json", () => {
  const v = load<{
    cases: {
      name: string;
      facts: {
        shares: number;
        vesting: Vesting | null;
        resolved: Record<string, number>;
        stop: number | null;
        accelerate_bp: number;
        cancel_at_stop: boolean;
      };
      at: {
        height: number;
        outstanding: number;
        vested: number;
        unvested: number;
        cancelled: number;
        forfeited: number;
        next: number | null;
      }[];
    }[];
  }>("vesting");
  for (const c of v.cases) {
    const lot = {
      holder: "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2",
      name: "x",
      class: "common",
      shares: c.facts.shares,
      vesting: c.facts.vesting,
      register_ref: "",
    };
    parseIssuance(lot, c.name);
    const f = { ...c.facts, resolved: new Map(Object.entries(c.facts.resolved)) };
    for (const { height, next, ...want } of c.at) {
      assert.deepEqual(vestedAt(f, height), want, `${c.name} at ${String(height)}`);
      assert.equal(nextVestingHeight(f, height), next, `${c.name}: next after ${String(height)}`);
    }
  }
});

test("count.json", () => {
  const v = load<{
    cases: {
      name: string;
      rule: DecisionRule;
      weights: Record<string, number>;
      total: number;
      founders: string[];
      ballots: { voter: string; choice: BallotBody["choice"] }[];
      basis: "deadline" | "consent";
      expect: Tally;
    }[];
  }>("count");
  for (const c of v.cases) {
    assert.deepEqual(
      count(c.rule, c.weights, c.total, c.founders, c.ballots, c.basis),
      c.expect,
      c.name,
    );
  }
});

test("charter.json: plain words, lint and redlines", () => {
  const v = load<{
    cases: {
      name: string;
      charter: Charter;
      context: LintContext | null;
      explain: unknown;
      lint: unknown;
    }[];
    redlines: { name: string; before: Charter; after: Charter; expect: unknown }[];
  }>("charter");
  for (const c of v.cases) {
    assert.deepEqual(parseCharter(c.charter), c.charter, c.name);
    assert.deepEqual(explain(c.charter), c.explain, c.name);
    assert.deepEqual(lint(c.charter, c.context ?? undefined), c.lint, c.name);
  }
  for (const r of v.redlines) assert.deepEqual(redline(r.before, r.after), r.expect, r.name);
});

describe("venture.json", async () => {
  const v = load<{
    bundle: Bundle;
    headers: Record<string, string>;
    verify: { problems: unknown; signatures: unknown };
    folds: {
      name: string;
      at: number;
      provisional: boolean;
      root: string;
      summary: unknown;
      state: unknown;
    }[];
  }>("venture");
  const headers = {
    getHeaderAt: async (h: number) => {
      const hex = v.headers[String(h)];
      return hex ? hexToBytes(hex) : null;
    },
  };
  // Fixture headers carry no proof of work, so check the proof against their Merkle roots only.
  // A live verifier also requires real work (otsAnchorCheck).
  const report = await verifyBundle(v.bundle, async (digest, anchor) => {
    const r = await verifiedAnchor(anchor.proof, digest, headers);
    if (!r) return { height: null, note: "the proof reaches no Bitcoin block yet" };
    return {
      height: r.blockHeight,
      note: `anchored in block ${String(r.blockHeight)} (${r.blockHash})`,
    };
  });

  test("the bundle verifies: signatures, digests and anchors", () => {
    assert.deepEqual(report.problems, v.verify.problems);
    assert.deepEqual(report.signatures, v.verify.signatures);
    assert.deepEqual(report.anchorFailures, []);
  });

  test("an anchor that doesn't check out is a failure; one still waiting for its block is not", async () => {
    // The real checker against these headers: they carry no proof of work, so every proof fails.
    const lying = await verifyBundle(v.bundle, otsAnchorCheck(headers));
    // Every proof that reaches a block fails there; one still waiting for its block doesn't.
    const sigs = Object.values(report.signatures).flat();
    const reached = sigs.filter((x) => x.anchor !== null).length;
    assert.ok(reached > 0 && reached < sigs.length);
    assert.equal(lying.anchorFailures.length, reached);
    assert.match(lying.anchorFailures[0]?.note ?? "", /could not be read or checked/);
    assert.deepEqual(lying.problems, []);
    // A check that throws fails too; a proof that reaches no block yet only waits.
    const thrown = await verifyBundle(v.bundle, async () => {
      throw new Error("explorer down");
    });
    assert.equal(thrown.anchorFailures.length, sigs.length);
    const waiting = await verifyBundle(v.bundle, async () => ({
      height: null,
      note: "the proof reaches no Bitcoin block yet",
    }));
    assert.deepEqual(waiting.anchorFailures, []);
  });

  for (const f of v.folds) {
    test(`fold: ${f.name}`, () => {
      const s = fold(report.records, { at: f.at, provisional: f.provisional });
      assert.deepEqual(summarize(s), f.summary);
      assert.equal(sha256Hex(canonicalJson(f.summary)), f.root);
      assert.equal(stateRootOf(s), f.root);
      subset(s, f.state);
    });
  }
});

for (const file of ["refusals", "seats", "rules", "witness"]) {
  describe(`${file}.json`, () => {
    const v = load<{
      bodies: Record<string, RecordBody>;
      cases: {
        name: string;
        records: { id: string; signatures: [string, number | null][] }[];
        folds: {
          at: number;
          provisional: boolean;
          error: string | null;
          root: string | null;
          state: unknown;
        }[];
      }[];
    }>(file);
    for (const c of v.cases) {
      test(c.name, () => {
        const records: SignedRecord[] = c.records.map((r) => {
          const raw = v.bodies[r.id];
          assert.ok(raw, `no body for ${r.id}`);
          const body = parseBody(raw);
          assert.equal(recordId(body), r.id);
          return { id: r.id, body, signatures: new Map(r.signatures) };
        });
        for (const f of c.folds) {
          const opts = { at: f.at, provisional: f.provisional };
          if (f.error !== null) {
            assert.throws(
              () => fold(records, opts),
              (e) => e instanceof FoldError && e.message === f.error,
            );
            continue;
          }
          const s = fold(records, opts);
          assert.equal(stateRootOf(s), f.root, `root at ${String(f.at)}`);
          subset(s, f.state);
          // The order records arrive in never matters: reversed, and eight seeded shuffles.
          const reversed = fold([...records].reverse(), opts);
          assert.equal(stateRootOf(reversed), f.root, `reversed, root at ${String(f.at)}`);
          for (let seed = 1; seed <= 8; seed++) {
            const shuffled = shuffle(records, seed);
            assert.equal(
              stateRootOf(fold(shuffled, opts)),
              f.root,
              `shuffle ${String(seed)}, root at ${String(f.at)}`,
            );
          }
        }
      });
    }
  });
}

/** A deterministic Fisher-Yates shuffle (mulberry32), so a failure names a seed that repeats it. */
function shuffle<T>(xs: readonly T[], seed: number): T[] {
  let t = seed >>> 0;
  const rand = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
