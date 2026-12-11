import assert from "node:assert/strict";
import { test } from "node:test";
import { quietSignIn } from "../server/auth/quiet.ts";

const req = (cookie?: string) =>
  new Request("https://cohold.space/api/auth/verify", cookie ? { headers: { cookie } } : {});

test("live checks and test addresses stay out of the owner's counts; people don't", () => {
  assert.equal(quietSignIn(req("a=1; cohold_quiet=1"), "ada@gmail.example"), true);
  assert.equal(quietSignIn(req(), "smoke-test@example.com"), true);
  assert.equal(quietSignIn(req(), "delivered+x@resend.dev"), true);
  assert.equal(quietSignIn(req(), "ada@proton.me"), false);
  assert.equal(quietSignIn(req("cohold_quiet=10"), null), false);
  assert.equal(quietSignIn(req("not_cohold_quiet=1"), null), false);
});
