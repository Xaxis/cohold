import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { test } from "node:test";
import { answerOwner, hashUser, type OwnerDeps } from "../server/ops.ts";

const keyId = "abcdefghijkl";
const secret = randomBytes(32).toString("base64url");
const env = { key: `ova_${keyId}.${secret}`, header: "x-ops" };
const NOW = 1_765_000_000_000;

/** Signs a request the way the console does: "<ts>.<nonce>.<METHOD> <path+search>\n<body>". */
function signed(
  method: "GET" | "POST",
  pathAndSearch: string,
  body = "",
  o: { ts?: number; nonce?: string; key?: string; secret?: string } = {},
): Request {
  const ts = o.ts ?? NOW;
  const nonce = o.nonce ?? randomBytes(16).toString("hex");
  const sig = createHmac("sha256", o.secret ?? secret)
    .update(`${String(ts)}.${nonce}.${method} ${pathAndSearch}\n${body}`)
    .digest("hex");
  return new Request(`https://cohold.space${pathAndSearch}`, {
    method,
    headers: {
      "x-ops-key": o.key ?? keyId,
      "x-ops-timestamp": String(ts),
      "x-ops-nonce": nonce,
      "x-ops-signature": `v1=${sig}`,
    },
    ...(method === "POST" ? { body } : {}),
  });
}

function deps(): OwnerDeps & { signedOut: string[]; asked: string[] } {
  const seen = new Set<string>();
  const signedOut: string[] = [];
  const asked: string[] = [];
  return {
    signedOut,
    asked,
    now: () => NOW,
    firstUse: async (n) => {
      if (seen.has(n)) return false;
      seen.add(n);
      return true;
    },
    snapshot: async () => ({ total: 7, newToday: 1, active7d: 3 }),
    people: async (q) => {
      asked.push(q);
      return [
        {
          id: "p_1",
          email: "a@example.com",
          name: "Ada",
          createdAt: new Date(NOW).toISOString(),
          lastSeenAt: null,
        },
      ];
    },
    signOut: async (id) => {
      signedOut.push(id);
      return 2;
    },
  };
}

test("a signed snapshot request gets the people counts and what the owner can do", async () => {
  const r = await answerOwner(signed("GET", "/api/owner?op=snapshot"), deps(), env);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.deepEqual(b.snapshot, { people: { total: 7, newToday: 1, active7d: 3 } });
  assert.deepEqual(b.can, { people: true, acts: ["sign_out"], switches: false });
});

test("people search and sign out everywhere act on what was asked", async () => {
  const d = deps();
  const r = await answerOwner(signed("GET", "/api/owner?op=people&q=ada"), d, env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).people[0].id, "p_1");
  assert.deepEqual(d.asked, ["ada"]);
  const body = JSON.stringify({ op: "act", act: "sign_out", person: "p_1" });
  const a = await answerOwner(signed("POST", "/api/owner", body), d, env);
  assert.equal(a.status, 200);
  assert.equal((await a.json()).said, "Signed out of 2 sessions.");
  assert.deepEqual(d.signedOut, ["p_1"]);
});

test("unsigned, stale, replayed, mis-keyed and tampered requests are all a bare 401", async () => {
  const d = deps();
  const bare = new Request("https://cohold.space/api/owner?op=snapshot");
  assert.equal((await answerOwner(bare, d, env)).status, 401);
  const stale = signed("GET", "/api/owner?op=snapshot", "", { ts: NOW - 61_000 });
  assert.equal((await answerOwner(stale, d, env)).status, 401);
  const wrongSecret = signed("GET", "/api/owner?op=snapshot", "", {
    secret: randomBytes(32).toString("base64url"),
  });
  assert.equal((await answerOwner(wrongSecret, d, env)).status, 401);
  const wrongKey = signed("GET", "/api/owner?op=snapshot", "", { key: "zzzzzzzzzzzz" });
  assert.equal((await answerOwner(wrongKey, d, env)).status, 401);
  // A signature over one path does not cover another.
  const req = signed("GET", "/api/owner?op=snapshot");
  const moved = new Request("https://cohold.space/api/owner?op=people&q=ada", {
    headers: req.headers,
  });
  assert.equal((await answerOwner(moved, d, env)).status, 401);
  // The same nonce twice: the second is refused even though its signature is good.
  const nonce = "0123456789abcdef0123456789abcdef";
  assert.equal(
    (await answerOwner(signed("GET", "/api/owner?op=snapshot", "", { nonce }), d, env)).status,
    200,
  );
  assert.equal(
    (await answerOwner(signed("GET", "/api/owner?op=snapshot", "", { nonce }), d, env)).status,
    401,
  );
  assert.deepEqual(d.signedOut, []);
});

test("without a key it answers 503; acts it doesn't offer and odd input are 400", async () => {
  assert.equal(
    (await answerOwner(signed("GET", "/api/owner?op=snapshot"), deps(), { header: "x-ops" }))
      .status,
    503,
  );
  const d = deps();
  const suspend = JSON.stringify({ op: "act", act: "suspend", person: "p_1" });
  assert.equal((await answerOwner(signed("POST", "/api/owner", suspend), d, env)).status, 400);
  const who = JSON.stringify({ op: "act", act: "sign_out", person: "'; drop table" });
  assert.equal((await answerOwner(signed("POST", "/api/owner", who), d, env)).status, 400);
  assert.equal((await answerOwner(signed("GET", "/api/owner?op=nope"), d, env)).status, 400);
  assert.deepEqual(d.signedOut, []);
});

test("user ids leave hashed exactly as the console's own client hashes them", () => {
  // From the console's published client: hashUser("abcdefghijkl", "p_test").
  assert.equal(hashUser("abcdefghijkl", "p_test"), "5ccee7bf829aa3cb1908eedd4c25cd3a");
});
