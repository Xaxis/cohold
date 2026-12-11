# Site pages and the anchor cron

The landing and explainer pages, the plumbing a host needs, and the job that keeps
OpenTimestamps proofs moving.

<!-- covers: page:/, page:/how, page:/privacy, api:GET /api/health, api:GET /robots.txt, api:GET /sitemap.xml, api:GET /manifest.webmanifest, api:GET /api/cron/anchors, api:GET /api/witness -->

## Sub-features

- landing: `/` ("Own what you back. Govern what you own."), built from `web/app/_landing/`:
  - the hero: a live share certificate of the demo venture (the newest listed venture's when there
    is no `demo-co`, a fixed one with no database), its owners and seal drawn from the register,
    above a ticker of its real records;
  - "What changes": a bento of four drawings (`Art.tsx`);
  - "Rules you can see before you sign": six default-charter rules as cards, with each vote rule
    drawn as a hundred dots (`RuleGlyph`);
  - "Time is counted in blocks": `TimeMachine.tsx`, four years of a made-up venture to drag or
    play, vesting from the protocol's own `timeVested`;
  - "How a venture forms": `Story.tsx`, four scenes that change as the steps scroll past (on a
    phone each step carries its scene);
  - "Rebuild it yourself": `Replay.tsx` types out the verifier's real lines for the venture
    (built on the server from its confirmed state, in `verify/cli.ts`'s words), then the two
    state-root seals slide together (`SealLock`);
  - a closing call to action.
- design system:
  - tokens and the base components are in `web/app/globals.css`: paper by day, the vault by night,
    and `.vault` forces the night palette on a band;
  - the shared pieces are in `web/app/system.css`: arrival on scroll, the certificate, the rule
    glyph, the ownership ring, the rubber stamp and the seal lock;
  - each page area has its own stylesheet: `landing.css`, `venture.css` and `pages.css`;
  - seals come from `web/lib/seal.ts`, drawn by `web/components/Seal.tsx` in iris ink
    (`--iris-0` to `--iris-3`);
  - the other components are `Certificate.tsx` (tilts toward the mouse via `Tilt.tsx`),
    `RuleGlyph.tsx` (whose arithmetic is in `web/lib/votes.ts`), `OwnershipRing.tsx`,
    `SealLock.tsx` and `Reveal.tsx`;
  - the mark is in `web/components/Mark.tsx` and `web/app/icon.svg`; the footer ends in an
    engraved wordmark.
- how: `/how` ("Ownership as signed records"): a contents list and seven illustrated parts, from
  who must sign what to how time is counted.
- privacy: `/privacy` ("What leaves your hands"): `PrivacyMap.tsx` draws your device, Cohold
  and the services it or your browser talks to as three rings; choosing a part lights its path and
  says what it gets and why. Then what is public (the register) against what is kept private, and
  the person's choices (join without email, the orangecheck identity, `?ov_ignore=1`). Keep it in
  step with what the code sends: Connect (`connect.ts`), mail, the console's tracker (`ops.ts`),
  OpenTimestamps and the verifier's block explorers.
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

- `tools/site/shots.ts` runs with reduced motion, so it shows every block in place, still. To see
  the motion (the arrival on scroll, the story scenes, the replay, the tilt), drive a context with
  `reducedMotion: "no-preference"` and keep the dev socket up through `withoutHotReload`
  (`tools/lib/chromium.ts`). A context that drops every socket message never hydrates, and then no
  scene ever changes.
- Class names here are global: a short generic one collides. `.term` once broke the shell blocks,
  which are now `pre.shell`. Prefix a new component's classes (`tm-`, `cert-`, `story-`).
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
