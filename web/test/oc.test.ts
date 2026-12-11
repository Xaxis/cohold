import assert from "node:assert/strict";
import { test } from "node:test";
import { decideOc, type OcAsker } from "../server/auth/oc-decide.ts";

const did = "did:oc:aaaa";
const me: OcAsker = { personId: "p_me", didOc: null, fresh: true };

test("a sign-in finds an account by its orangecheck identity alone, or makes a new one", () => {
  assert.deepEqual(decideOc({ did, known: "p_known", viewer: null, link: false }), {
    kind: "sign_in",
    personId: "p_known",
  });
  assert.deepEqual(decideOc({ did, known: null, viewer: null, link: false }), { kind: "join" });
  // Signed in as someone else, a plain sign-in still never links: it is that identity's account.
  assert.deepEqual(decideOc({ did, known: null, viewer: me, link: false }), { kind: "join" });
});

test("linking takes a fresh sign-in, an unlinked account and an identity no one else uses", () => {
  assert.deepEqual(decideOc({ did, known: null, viewer: me, link: true }), {
    kind: "link",
    personId: "p_me",
  });
  const refused = (viewer: OcAsker | null, known: string | null) => {
    const d = decideOc({ did, known, viewer, link: true });
    return d.kind === "refuse" ? d.error : d.kind;
  };
  assert.equal(refused(null, null), "signed_out");
  assert.equal(refused({ ...me, fresh: false }, null), "not_fresh");
  assert.equal(refused({ ...me, didOc: "did:oc:other" }, null), "already_linked");
  assert.equal(refused(me, "p_someone_else"), "did_taken");
  // Linking the identity the account already has is just a sign-in, fresh or not.
  assert.deepEqual(
    decideOc({ did, known: "p_me", viewer: { ...me, didOc: did, fresh: false }, link: true }),
    { kind: "sign_in", personId: "p_me" },
  );
});
