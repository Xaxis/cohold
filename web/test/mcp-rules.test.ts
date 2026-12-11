import assert from "node:assert/strict";
import { test } from "node:test";
import { redirectProblem } from "../server/mcp/oauth.ts";
import { scopeWhile, visibleCollecting } from "../server/mcp/rules.ts";

test("an app can't send people back to Cohold's own host, but local callbacks still work", () => {
  const own = process.env.PUBLIC_ORIGIN;
  process.env.PUBLIC_ORIGIN = "https://cohold.space";
  try {
    assert.match(redirectProblem("https://cohold.space/evil") ?? "", /Cohold itself/);
    assert.match(redirectProblem("https://www.cohold.space/x") ?? "", /Cohold itself/);
    assert.equal(redirectProblem("https://claude.ai/api/mcp/auth_callback"), null);
    assert.equal(redirectProblem("http://127.0.0.1:33418/callback"), null);
    assert.equal(redirectProblem("http://localhost:6274/oauth/callback"), null);
    assert.equal(redirectProblem("https://notcohold.space/cb"), null);
  } finally {
    if (own === undefined) delete process.env.PUBLIC_ORIGIN;
    else process.env.PUBLIC_ORIGIN = own;
  }
});

test("records still collecting signatures are listed only to their maker or a key they wait on", () => {
  const rows = [
    { id: "mine", created_by: "p_me", needs: ["bc1other"] },
    { id: "waits-on-me", created_by: "p_x", needs: ["bc1mine", "bc1other"] },
    { id: "someone-elses-ballot", created_by: "p_x", needs: ["bc1other"] },
    { id: "unowned", created_by: null, needs: [] },
  ];
  assert.deepEqual(
    visibleCollecting(rows, "p_me", ["bc1mine"]).map((r) => r.id),
    ["mine", "waits-on-me"],
  );
  assert.deepEqual(visibleCollecting(rows, "p_stranger", []), []);
});

test("while orangecheck can't be checked, a connection may only read", () => {
  assert.deepEqual(scopeWhile(["read", "prepare", "owner"], "unverified"), ["read"]);
  assert.deepEqual(scopeWhile(["read", "prepare", "owner"], "live"), ["read", "prepare", "owner"]);
  assert.deepEqual(scopeWhile(["prepare"], "unverified"), []);
});
