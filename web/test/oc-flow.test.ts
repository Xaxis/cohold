import assert from "node:assert/strict";
import { test } from "node:test";
import type { OcAsker } from "../server/auth/oc-decide.ts";
import { type OcFlowDeps, runOcSignIn } from "../server/auth/oc-flow.ts";

const did = "did:oc:aaaa";
const token = { did, name: "Ada", jti: "j1", expires: new Date(Date.now() + 3600_000) };

/** Fake storage that records what was done, in order. */
function deps(o: Partial<OcFlowDeps> & { knownAs?: string | null } = {}) {
  const done: string[] = [];
  const d: OcFlowDeps = {
    spend: async () => {
      done.push("spend");
      return true;
    },
    revoke: () => done.push("revoke"),
    known: async () => o.knownAs ?? null,
    joinClosed: async () => false,
    suspended: async () => false,
    join: async () => {
      done.push("join");
      return { personId: "p_new", created: true };
    },
    link: async () => {
      done.push("link");
      return true;
    },
    ...o,
  };
  return { d, done };
}

const fresh: OcAsker = { personId: "p_me", didOc: null, fresh: true };

test("a refusal leaves the token unspent, so the person can try again (LOW-6)", async () => {
  for (const [viewer, extra] of [
    [{ ...fresh, fresh: false }, {}],
    [fresh, { knownAs: "p_other" }],
  ] as const) {
    const { d, done } = deps(extra);
    const r = await runOcSignIn({ ...token, link: true, viewer }, d);
    assert.equal(r.kind, "refuse");
    assert.deepEqual(done, []);
  }
  const closed = deps({ joinClosed: async () => true });
  assert.equal(
    (await runOcSignIn({ ...token, link: false, viewer: null }, closed.d)).kind,
    "refuse",
  );
  assert.deepEqual(closed.done, []);
  const held = deps({ knownAs: "p_held", suspended: async () => true });
  const r = await runOcSignIn({ ...token, link: false, viewer: null }, held.d);
  assert.equal(r.kind === "refuse" && r.error, "suspended");
  assert.deepEqual(held.done, []);
});

test("a token is spent once, before any write, and a replay changes nothing", async () => {
  const { d, done } = deps();
  const r = await runOcSignIn({ ...token, link: false, viewer: null }, d);
  assert.deepEqual(r, { kind: "session", personId: "p_new", joined: true, linked: false });
  assert.deepEqual(done, ["spend", "revoke", "join"]);
  const again = deps({ spend: async () => false });
  const r2 = await runOcSignIn({ ...token, link: false, viewer: null }, again.d);
  assert.equal(r2.kind === "refuse" && r2.error, "oc_replayed");
  assert.deepEqual(again.done, []);
});

test("two first sign-ins for one identity: the second signs in to the account the first made (LOW-2)", async () => {
  const { d } = deps({ join: async () => ({ personId: "p_first", created: false }) });
  const r = await runOcSignIn({ ...token, link: false, viewer: null }, d);
  assert.deepEqual(r, { kind: "session", personId: "p_first", joined: false, linked: false });
});

test("a link that changed nothing is refused, with no session for an identity not held (LOW-3)", async () => {
  const { d, done } = deps({
    link: async () => {
      done.push("link");
      return false;
    },
  });
  const r = await runOcSignIn({ ...token, link: true, viewer: fresh }, d);
  assert.equal(r.kind === "refuse" && r.status, 409);
  assert.deepEqual(done, ["spend", "revoke", "link"]);
  const ok = deps();
  assert.deepEqual(await runOcSignIn({ ...token, link: true, viewer: fresh }, ok.d), {
    kind: "session",
    personId: "p_me",
    joined: false,
    linked: true,
  });
});
