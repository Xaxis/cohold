# Site pages and the anchor cron

The landing and explainer pages, the plumbing a host needs, and the job that keeps
OpenTimestamps proofs moving.

<!-- covers: page:/, page:/how, page:/privacy, page:/pricing, page:/terms, api:GET /opengraph-image, api:GET /v/[slug]/opengraph-image, api:GET /api/health, api:GET /robots.txt, api:GET /sitemap.xml, api:GET /manifest.webmanifest, api:GET /apple-icon, api:GET /api/cron/anchors, api:GET /api/witness -->

## Sub-features

- landing: `/` ("The cap table nobody can quietly edit."), built from `web/app/_landing/`. Each
  section is headed like a register page: its name in a mono margin (`.sec-head`), then the title.
  - the hero: `Tamper.tsx`, the demo venture's real holdings (the newest listed venture's when
    there is no `demo-co`; no hero register without a database) under a seal drawn from its
    confirmed state root. Each holding is an input: change it and the browser folds the root again
    with the protocol's own `stateRootOf`; the seal and root change, the differing characters are
    marked, and "Doesn't match" names the edit, with "Put it back";
  - "The charter": `RuleBench.tsx`, five default-charter decisions to pick; sliders for the yes
    share and the turnout, or "The founders alone". The sentence is the protocol's `explain()`, the
    dots are `RuleGlyph`, the field below is what the software enforces, and the protocol's `lint()`
    lists what is dangerous or worth a look ("The founders alone" on "Remove a founder" is danger);
  - "The clock": `TimeMachine.tsx` (classes `bc-`), four years of a made-up venture on a strip of
    monthly block cells to drag or play, vesting from the protocol's own `timeVested`;
  - "Your assistant": `AgentDesk.tsx`, an exchange in which an assistant connected over MCP
    prepares a vote under the default charter; the record reads "Not binding yet" until "Sign with
    your passkey" stamps it "Signed" (nothing is sent);
  - "Without us": `Replay.tsx` types out the verifier's real lines for the venture (built on the
    server from its confirmed state, in `verify/cli.ts`'s words), then the two state-root seals
    slide together (`SealLock`). Its switch "Cohold is gone" retypes the same lines from
    `./<slug>.bundle.json` (the verifier reads a saved bundle) and the seals still lock;
  - a closing call to action, with the pilot and pricing line from `web/lib/pricing.ts`.
- design system:
  - tokens and the base components are in `web/app/globals.css`: white paper and black ink by day,
    near-black by night, and `.vault` forces the night palette on a band. Colour means something:
    signature blue (`--engrave`, `--seal`) for what is signed or asks to be, amber (`--brass`) for
    Bitcoin block heights, red (`--danger`) for what doesn't match. Controls are square;
  - type: Schibsted Grotesk sets the page, IBM Plex Mono what a machine checks, and Newsreader only
    a charter's clauses (`.charter`);
  - the shared pieces are in `web/app/system.css`: arrival on scroll, the register card
    (`Certificate.tsx`: seal, name, a bar split by holding, holders, who signed), the rule glyph, the
    ownership ring, printed status tags (`.stamp`), the seal lock and `.live`;
  - each page area has its own stylesheet: `landing.css`, `venture.css`, `pages.css` and
    `how/how.css`;
  - seals come from `web/lib/seal.ts`, drawn by `web/components/Seal.tsx` in iris ink
    (`--iris-0` to `--iris-3`);
  - owner colours `.o0` to `.o5` are a categorical palette checked for colour-blind separation in
    both themes;
  - the other components are `RuleGlyph.tsx` (whose arithmetic is in `web/lib/votes.ts`),
    `OwnershipRing.tsx`, `SealLock.tsx` and `Reveal.tsx`;
  - the header (`web/components/Nav.tsx`) is opaque and sticky, with Ventures, Verify, How it
    works, Assistants (`/connect`, see [mcp](mcp.md)) and Pricing; at 760 px and under its links
    fold into a "Menu" disclosure that closes when one of its links is followed;
  - the mark is in `web/components/Mark.tsx`; the favicon `web/app/icon.svg` and the home-screen
    icon `web/app/apple-icon.tsx` (a 180 px PNG, which iPhones need) draw the same rosette in white
    on an ink square;
  - a page that fails to render shows `web/app/error.tsx` ("This page didn't load", Try again,
    the server's reference); a failing root layout shows `web/app/global-error.tsx`, which brings
    its own document. Both say first that nothing signed is lost.
- how: `/how` ("Ownership as signed records"): a contents list and seven illustrated parts, from
  who must sign what to how time is counted. The contents list marks the part being read
  (`aria-current="location"`, set by `web/components/Spy.tsx`); `/terms` does the same.
- privacy: `/privacy` ("What leaves your hands"): `PrivacyMap.tsx` draws your device, Cohold
  and the services it or your browser talks to as three rings; choosing a part lights its path and
  says what it gets and why. Then what is public (the register) against what is kept private, and
  the person's choices (join without email, the orangecheck identity, connected apps, `?ov_ignore=1`,
  deleting the account from `/key#delete`). It names the operator under the lede: "Cohold is made
  and run by Atypic, a software business based in Alaska, United States." Keep it in
  step with what the code sends: Connect (`connect.ts`), mail, the console's tracker (`ops.ts`),
  OpenTimestamps and the verifier's block explorers.
- pricing: `/pricing` ("One price per venture."): `PriceMeter.tsx` lets the reader drag a
  venture's owners (2 to 500) and what it has raised; the seal's price changes only when owners
  pass 25 (Open, $0, to Register), never with the raise. Then the three plans as the columns of one
  table (what ships during 2027 is tagged "2027"; on a phone each feature takes its own line with
  the three answers under it), what Cohold never charges for (set large, not struck out),
  questions answered in plain text, and a start. Every
  price and the pilot's end come from `web/lib/pricing.ts`; nothing bills yet (the pilot is free).
- terms: `/terms` ("The terms, set out like a charter"): numbered clauses in the charter's own
  style (`.charter`), in sections linked from a contents list. They quote the pilot's end from
  `web/lib/pricing.ts`. Clause 1 names the operator (Atypic, "we", based in Alaska, United States);
  "Using Cohold fairly" says an account can be deleted from the key page and that deleting, like a
  suspension, never changes a register. "The fine print" sets the governing law (Alaska, United
  States, mirroring Atypic's own terms) and gives the private contact, `CONTACT_EMAIL` in
  `web/lib/contact.ts` (hello@cohold.space, forwarded to the owner by the registrar's mail
  forwarding; the domain's MX records are the registrar's, while sign-in mail still goes out
  through Resend on `send.cohold.space`). /privacy gives the same address for privacy requests and
  for deleting an account someone can't sign in to, and the deletion receipt (`deletedMail`) names
  it. Bump `UPDATED` with every change.
- link previews: `/opengraph-image` (every page without its own) and `/v/<slug>/opengraph-image`
  (a venture's name, tagline, seal, ownership split and formation block, from its register) are
  1200x630 PNGs drawn by `web/components/OgCard.tsx` in the site's own type (WOFF files and their
  OFL licences in `web/assets/og`, traced into the route by `next.config.ts`). The seal is the same
  geometry as `Seal.tsx` (`lib/seal.ts`), written out as SVG: Next refuses `react-dom/server` in app
  code. Pages carry `og:image` and `twitter:card` `summary_large_image`. Check:
  `curl -s -o /tmp/og.png -w "%{http_code} %{content_type}\n" localhost:$PORT/v/demo-co/opengraph-image`
  answers `200 image/png`; open the file and see Demo Co.'s name, seal and 60/40 bar.
- health: `/api/health` answers `{"ok":true,"build":"<sha or dev>"}`; `ok` means the database answered.
- robots, sitemap (static pages plus listed ventures), manifest.
- cron: `/api/cron/anchors` (Bearer `CRON_SECRET`; Vercel runs it every 10 minutes per
  `web/vercel.json`) signs the witness checkpoints that are due (`web/server/register/witness.ts`),
  resubmits stamps whose first calendar submission failed, upgrades pending proofs, and hourly
  sweeps expired sign-in rows and retries deleting the orangecheck identities of deleted accounts
  that orangecheck couldn't take (`forgotten`: `{deleted, left}`). Each step runs on its own: one that throws is named in `failed`
  and the run answers 500, but the others still run.
- witness: `/api/witness` answers this host's publication witness (D16):
  `{"address":"bc1p...","grace_blocks":1008,"heartbeat_blocks":144}`, or `"address":null` when
  `WITNESS_KEY` is unset (new charters then name no witness, and lint marks them danger).

## How to reach it

- Browse `/` and `/how`; the others by URL.

## How to check it

Static: `pnpm typecheck`, `pnpm lint`.

Runtime:

```sh
for u in / /how /pricing /terms /api/health /api/witness /robots.txt /sitemap.xml /manifest.webmanifest /apple-icon /no-such; do
  printf "%s " $u; curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT$u; done
curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT/api/cron/anchors          # 401
S="$(grep '^CRON_SECRET=' .env | cut -d= -f2- | tr -d '"')"
curl -s -H "authorization: Bearer $S" localhost:$PORT/api/cron/anchors
```

Pricing and the landing's demos, by hand in a browser: on `/pricing` drag Owners past 25 and
the seal turns from "Open $0" to "Register $990"; drag "Raised so far" and only the sentence under
it changes. On `/`, type one more share into Ben Founder's holding: the root and seal change and
"Doesn't match. Nobody signed a register where Ben Founder holds 4,000,001." appears; "Put it back"
restores the signed root. Under "The charter", press "The founders alone": the sentence changes and
a "Dangerous" finding appears. "Sign with your passkey" stamps the prepared vote "Signed", and
"Cohold is gone" retypes the verifier from `./demo-co.bundle.json` to the same root.

Proves it when: every page answers 200 and `/no-such` 404; the cron answers 401 without the
secret, and with it a body like
`{"checkpoints":{"ventures":0,"signed":0},"submitted":{"submitted":0,"failed":0},"anchors":{"checked":5,"confirmed":0},"swept":...,"failed":[]}`.
`/apple-icon` answers `200 image/png`. The error page: run a production build (`next build`, then
`next start`) with a `DATABASE_URL` that refuses (`postgres://x:x@127.0.0.1:1/x`). `/ventures`
answers 500 with Next's error shell, and a browser then shows "This page didn't load", Try again,
Go home and a reference, inside the site's header and footer. Under `next dev` the same page
reloads itself in a loop: that is the dev server recovering, not the page.
`curl -s localhost:$PORT/api/witness` names a `bc1p` address when `WITNESS_KEY` is set
(`web/.env.local` has a local one; production's is made once by `deploy.sh`).

## Gotchas

- `tools/site/shots.ts` runs with reduced motion, so it shows every block in place, still. To see
  the motion (the arrival on scroll, the clock playing, the replay), drive a context with
  `reducedMotion: "no-preference"` and keep the dev socket up through `withoutHotReload`
  (`tools/lib/chromium.ts`). A context that drops every socket message never hydrates, and then no
  scene ever changes.
- Class names here are global: a short generic one collides. `.term` once broke the shell blocks,
  which are now `pre.shell`. Prefix a new component's classes (`tp-`, `rb-`, `bc-`, `cert-`). The terms page owns `tm-`.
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
