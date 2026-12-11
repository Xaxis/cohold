import assert from "node:assert/strict";
import { test } from "node:test";
import { trackerRewrite } from "../server/tracker.ts";

const origin = "https://console.example";
const withCookie = () =>
  new Headers({
    cookie: "__Host-cohold_session=SECRET; __Host-cohold_device=D",
    "user-agent": "UA",
  });

test("the tracker's three paths reach the console without the visitor's cookies", () => {
  for (const [path, file] of [
    ["/_o/s.js", "s.js"],
    ["/_o/v.js", "v.js"],
    ["/_o/e", "e"],
  ] as const) {
    const r = trackerRewrite(path, "?x=1", withCookie(), origin, true);
    assert.ok(r, path);
    assert.equal(r.url, `${origin}/${file}?x=1`);
    assert.equal(r.headers.get("cookie"), null);
    assert.equal(r.headers.get("user-agent"), "UA");
  }
});

test("nothing else is proxied, and without a safe origin nothing is", () => {
  assert.equal(trackerRewrite("/_o/signin", "", withCookie(), origin, true), null);
  assert.equal(trackerRewrite("/_o/s.js", "", withCookie(), undefined, true), null);
  assert.equal(trackerRewrite("/_o/s.js", "", withCookie(), "http://127.0.0.1:4799", true), null);
  assert.ok(trackerRewrite("/_o/s.js", "", withCookie(), "http://127.0.0.1:4799", false));
  assert.equal(
    trackerRewrite("/_o/s.js", "", withCookie(), "https://evil.example/path", true),
    null,
  );
});
