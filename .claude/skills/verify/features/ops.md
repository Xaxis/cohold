# Operations

Scripts that drive, ship and check the whole app, and what the owner's operations console reads
from it.

<!-- covers: job:*, api:* /api/owner -->

## Sub-features

- smoke: `web/scripts/smoke.ts` drives the whole signed flow over HTTP with real keys.
- mcp-smoke: `web/scripts/mcp-smoke.ts` drives connected apps end to end: OAuth, the MCP tools,
  signing what they prepare, refresh, revocation (recipe in [mcp](mcp.md)).
- deploy: `tools/site/deploy.sh` archives HEAD, deploys to the Vercel project `cohold`,
  sets its environment, and proves the deploy live on `cohold.space`: the build marker, headers,
  assets, 404, sign-in, health, page shots, then `www` and the `vercel.app` alias redirecting
  pages there (308, path and query kept) while their APIs still answer.
- migrate: `pnpm --filter @cohold/web migrate` applies `web/db/migrations/*.sql` through
  `MIGRATE_DATABASE_URL` (the session pooler, port 5432).
- flow: `tools/site/flow.ts --url <origin> [--out <dir>]` drives the real UI in Chromium with a
  virtual passkey authenticator (PRF): two founders join with passkeys, form a venture, vote and
  record the result, with `/verify` agreeing at each stage. 26 steps, about 10 minutes; it prints
  the run's names first and forgets its `browser-test` venture at the end.
- console (`web/server/ops.ts`): the owner's operations console. Its address and header prefix
  come from `OPS_ORIGIN` and `OPS_HEADER` in `.env` (the repo is public: never write the
  console's name in it). `OPS_SITE` loads its cookieless tracker from `/_o/s.js`, which with
  `/_o/v.js` and `/_o/e` is rewritten to the console by `web/proxy.ts` (`trackerRewrite` in `web/server/tracker.ts`, tested in `web/test/tracker.test.ts`) with the
  visitor's Cookie header dropped; `/invite/**` and
  `/drafts/**` are never counted. `OPS_PUSH_KEY` pushes `user.signup`, `user.signin` (from
  `auth/after-sign-in.ts`) and `error` (from `web/instrumentation.ts`), only when
  `VERCEL_ENV=production`, with person ids hashed. `OPS_ADMIN_KEY` signs the console's requests
  to `GET|POST /api/owner`: snapshot (people total, new today, active in 7 days), people search,
  and `sign_out` (every session and every connected app, `endAllSessions`).
- shots: `tools/site/shots.ts --url <origin> --out <dir>` captures every sitemap page at
  1440 and 390 px, light and dark, and fails on axe serious or critical findings, sideways
  scroll, a missing gutter, a CSP refusal, or a click on /signin's "Sign in with orangecheck"
  that opens no window.

## How to reach it

- From the repository root, as in `../SKILL.md`. Run shots and builds through the
  machine's heavy-job wrapper if it has one.

## How to check it

Runtime:

```sh
cd web && node --env-file=../.env scripts/smoke.ts http://localhost:$PORT "Smoke Test $(date +%H%M)"; echo "exit $?"
```

Proves it when it prints, in order, and exits 0:

```
joined: Ada Founder bc1p...
joined: Ben Founder bc1p...
draft d_...: Ben accepted
formed: http://localhost:$PORT/v/smoke-test-...
proposal <64 hex>
holders: Ada Founder 6000000, Ben Founder 4000000
vote: resolved passed=true yes=10000000 of 10000000
act: update posted; 6000000 shares and the seat moved to a new key; Ben resigned   (SMOKE_ACT=1)
OK http://localhost:$PORT/v/smoke-test-...
```

Then forget the venture (see `../SKILL.md`).

Browser flow (through the heavy-job wrapper): `node tools/site/flow.ts --url
http://localhost:$PORT --out <dir>`. Proves it when every step prints `ok`, the last line is
`{"ok":true,...}` and it exits 0. Ctrl-C skips its cleanup: forget the names it printed first.

Owner endpoint (signed as the console signs; prints 200 and the people counts, then 401):

```sh
node --env-file=.env --input-type=module -e '
import { createHmac, randomBytes } from "node:crypto";
const [, id, secret] = /^ova_([a-z0-9]{12})\.(.+)$/.exec(process.env.OPS_ADMIN_KEY);
const h = process.env.OPS_HEADER, path = "/api/owner?op=snapshot";
const ts = String(Date.now()), nonce = randomBytes(16).toString("hex");
const sig = createHmac("sha256", secret).update(`${ts}.${nonce}.GET ${path}\n`).digest("hex");
const r = await fetch(`http://localhost:'$PORT'${path}`, { headers: { [`${h}-key`]: id,
  [`${h}-timestamp`]: ts, [`${h}-nonce`]: nonce, [`${h}-signature`]: `v1=${sig}` } });
console.log(r.status, await r.text());
console.log((await fetch(`http://localhost:'$PORT'${path}`)).status);'
```

Tracker: `curl -s localhost:$PORT/_o/s.js -o /dev/null -w "%{http_code} %{content_type}"`
answers `200 application/javascript`. To prove no cookie leaves, start the dev server with
`OPS_ORIGIN=http://127.0.0.1:4799` (allowed outside production) and a tiny local server there that
logs `req.headers.cookie`, then `curl -H 'cookie: __Host-cohold_session=x' localhost:$PORT/_o/s.js`:
the log shows `cookie: null`. and `/` has `<script ... src="/_o/s.js" data-site="ws_...">`.
The console's own site check proves a visit lands; its session runs it.

Deploy: `tools/site/deploy.sh` needs `VERCEL_TOKEN`; it prints `ok` per check and the live
URL, and exits non-zero naming the first failed check.

## Gotchas

- Never run migrations or `set` through the transaction pooler (port 6543).
- The smoke venture is real and public; forget it afterwards.
- Account creation is limited to 10 per IP per hour; a 429 names the wait.
- `/api/owner` is open in `proxy.ts` (no session) and checks its own signature; a nonce is kept
  in `cohold.used_nonces` until it could no longer be fresh, and the hourly sweep drops it.
- Local runs and the flow never push events (`VERCEL_ENV` is unset), but the local tracker tag
  still loads; the console never counts localhost.
- A live check on cohold.space must not count as a real sign-up: give its browser the cookie
  `cohold_quiet=1` (domain cohold.space), or sign in with an address at example.com, example.org,
  example.net or resend.dev (`web/server/auth/quiet.ts`). Connect identities are still made, so
  delete them with the account.
