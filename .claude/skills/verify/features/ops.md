# Operations

Scripts that drive, ship and check the whole app.

<!-- covers: job:* -->

## Sub-features

- smoke: `web/scripts/smoke.ts` drives the whole signed flow over HTTP with real keys.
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
- shots: `tools/site/shots.ts --url <origin> --out <dir>` captures every sitemap page at
  1440 and 390 px, light and dark, and fails on axe serious or critical findings, sideways
  scroll, a missing gutter, or a CSP refusal.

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

Deploy: `tools/site/deploy.sh` needs `VERCEL_TOKEN`; it prints `ok` per check and the live
URL, and exits non-zero naming the first failed check.

## Gotchas

- Never run migrations or `set` through the transaction pooler (port 6543).
- The smoke venture is real and public; forget it afterwards.
- Account creation is limited to 10 per IP per hour; a 429 names the wait.
