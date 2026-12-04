# Site pages and the anchor cron

The landing and explainer pages, the plumbing a host needs, and the job that keeps
OpenTimestamps proofs moving.

<!-- covers: page:/, page:/how, api:GET /api/health, api:GET /robots.txt, api:GET /sitemap.xml, api:GET /manifest.webmanifest, api:GET /api/cron/anchors, api:GET /api/witness -->

## Sub-features

- landing: `/` ("Own what you back. Govern what you own."): the demo venture's seal turning in
  the hero (the newest listed venture's when there is no `demo-co`, a fixed one with no database),
  the default charter as a sheet, an illustrated block ruler, the vault band comparing two
  state-root seals, and the four steps.
- design system: tokens and every component in `web/app/globals.css` (paper by day, the vault by
  night, `.vault` forces the night palette on a band); seals from `web/lib/seal.ts` drawn by
  `web/components/Seal.tsx`; the mark in `web/components/Mark.tsx` and `web/app/icon.svg`.
- how: `/how` ("Ownership as signed records"): who must sign what, and how time is counted.
- health: `/api/health` answers `{"ok":true,"build":"<sha or dev>"}`; `ok` means the database answered.
- robots, sitemap (static pages plus listed ventures), manifest.
- cron: `/api/cron/anchors` (Bearer `CRON_SECRET`; Vercel runs it every 10 minutes per
  `web/vercel.json`) signs the witness checkpoints that are due (`web/server/register/witness.ts`),
  resubmits stamps whose first calendar submission failed, upgrades pending proofs, and hourly
  sweeps expired sign-in rows.
- witness: `/api/witness` answers this host's publication witness (D16):
  `{"address":"bc1p...","grace_blocks":1008,"heartbeat_blocks":144}`, or `"address":null` when
  `WITNESS_KEY` is unset (new charters then name no witness, and lint marks them danger).

## How to reach it

- Browse `/` and `/how`; the others by URL.

## How to check it

Static: `pnpm typecheck`, `pnpm lint`.

Runtime:

```sh
for u in / /how /api/health /api/witness /robots.txt /sitemap.xml /manifest.webmanifest /no-such; do
  printf "%s " $u; curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT$u; done
curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT/api/cron/anchors          # 401
S="$(grep '^CRON_SECRET=' .env | cut -d= -f2- | tr -d '"')"
curl -s -H "authorization: Bearer $S" localhost:$PORT/api/cron/anchors
```

Proves it when: every page answers 200 and `/no-such` 404; the cron answers 401 without the
secret, and with it a body like
`{"checkpoints":{"ventures":0,"signed":0},"submitted":{"submitted":0,"failed":0},"anchors":{"checked":5,"confirmed":0},"swept":...}`.
`curl -s localhost:$PORT/api/witness` names a `bc1p` address when `WITNESS_KEY` is set
(`web/.env.local` has a local one; production's is made once by `deploy.sh`).

## Gotchas

- A turning seal must stay a stack of `<svg>` elements turned by CSS (`.seal-stack`). Turning the
  `<g>` bands inside one SVG redraws thousands of segments every frame: SwiftShader screenshots
  then time out, and phones burn battery.

- Never print `CRON_SECRET` or `WITNESS_KEY`; read them into a variable as above.
- Never change production's `WITNESS_KEY`: every charter made there names its address, and a new
  key leaves them all with a silent witness. The local key and production's differ, so each cron
  only checkpoints the ventures that name its own key.
- The local cron also upgrades production's pending proofs (shared database); that is safe.
- Pages answer only on the host in `PUBLIC_ORIGIN` (`web/server/canonical.ts`); any other host
  gets a 308 there, so a local run must set `PUBLIC_ORIGIN` to its own origin, port included.
  APIs answer on every host.
- The cron writes upgraded proofs to the shared database; that is its job and safe to run.
