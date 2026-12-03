# Site pages and the anchor cron

The landing and explainer pages, the plumbing a host needs, and the job that keeps
OpenTimestamps proofs moving.

<!-- covers: page:/, page:/how, api:GET /api/health, api:GET /robots.txt, api:GET /sitemap.xml, api:GET /manifest.webmanifest, api:GET /api/cron/anchors -->

## Sub-features

- landing: `/` ("Own what you back. Govern what you own.").
- how: `/how` ("Ownership as signed records"): who must sign what, and how time is counted.
- health: `/api/health` answers `{"ok":true,"build":"<sha or dev>"}`; `ok` means the database answered.
- robots, sitemap (static pages plus listed ventures), manifest.
- cron: `/api/cron/anchors` (Bearer `CRON_SECRET`; Vercel runs it every 10 minutes per
  `web/vercel.json`) resubmits stamps whose first calendar submission failed, upgrades
  pending proofs, and hourly sweeps expired sign-in rows.

## How to reach it

- Browse `/` and `/how`; the others by URL.

## How to check it

Static: `pnpm typecheck`, `pnpm lint`.

Runtime:

```sh
for u in / /how /api/health /robots.txt /sitemap.xml /manifest.webmanifest /no-such; do
  printf "%s " $u; curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT$u; done
curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT/api/cron/anchors          # 401
S="$(grep '^CRON_SECRET=' .env | cut -d= -f2- | tr -d '"')"
curl -s -H "authorization: Bearer $S" localhost:$PORT/api/cron/anchors
```

Proves it when: every page answers 200 and `/no-such` 404; the cron answers 401 without the
secret, and with it a body like
`{"submitted":{"submitted":0,"failed":0},"anchors":{"checked":5,"confirmed":0},"swept":...}`.

## Gotchas

- Never print `CRON_SECRET`; read it into a variable as above.
- Pages answer only on the host in `PUBLIC_ORIGIN` (`web/server/canonical.ts`); any other host
  gets a 308 there, so a local run must set `PUBLIC_ORIGIN` to its own origin, port included.
  APIs answer on every host.
- The cron writes upgraded proofs to the shared database; that is its job and safe to run.
