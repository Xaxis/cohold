import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalUrl } from "../server/canonical.ts";

const HOME = "https://cohold.space";
/** A request whose Host header matches the URL Next built for it, as on a real domain. */
const on = (method: string, href: string, origin: string | undefined) =>
  canonicalUrl(method, new URL(href), new URL(href).host, origin);

test("a page on another host moves to PUBLIC_ORIGIN, keeping its path and query", () => {
  assert.equal(
    on("GET", "https://cohold-green.vercel.app/v/demo-co?at=978407", HOME)?.href,
    "https://cohold.space/v/demo-co?at=978407",
  );
  assert.equal(
    on("HEAD", "https://cohold-abc123-team.vercel.app/key", HOME)?.href,
    "https://cohold.space/key",
  );
  // In dev Next builds the URL on its own address; the browser's host still decides.
  assert.equal(
    canonicalUrl(
      "GET",
      new URL("http://localhost:4710/signin"),
      "localhost:4710",
      "http://cohold.test:4710",
    )?.href,
    "http://cohold.test:4710/signin",
  );
});

test("pages already on PUBLIC_ORIGIN, APIs, writes and an unset origin stay put", () => {
  assert.equal(on("GET", "https://cohold.space/v/demo-co", HOME), null);
  assert.equal(on("GET", "https://x.vercel.app/api/health", HOME), null);
  assert.equal(on("POST", "https://x.vercel.app/signin", HOME), null);
  assert.equal(on("GET", "https://x.vercel.app/", undefined), null);
});

test("the canonical host never redirects, whatever URL Next built", () => {
  // If Next ever built every request on a deployment URL, cohold.space must still be served.
  const deployment = new URL("https://cohold-abc123-team.vercel.app/");
  assert.equal(canonicalUrl("GET", deployment, "cohold.space", HOME), null);
});

test("a redirect Next would make relative is not sent, so it cannot loop", () => {
  // Next calls 127.0.0.1 localhost, and turns a redirect to its own host into a relative one.
  const url = new URL("http://localhost:4710/");
  assert.equal(canonicalUrl("GET", url, "127.0.0.1:4710", "http://localhost:4710"), null);
});
