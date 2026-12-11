# The owner's desk

The site owner's console at `/admin`: what needs them, the numbers, every person, venture and
anchor, the activity log, and the switches. Only accounts listed in `OWNER_EMAILS` or
`OWNER_DIDS` (root `.env` and Vercel, never the repo) open it; to anyone else every page and
`/api/admin` answer 404.

<!-- covers: page:/admin, page:/admin/*, page:/admin/people/[id], api:POST /api/admin -->

## Sub-features

- overview `/admin`: "Needs you" (`waiting()` in `web/server/admin.ts`: anchors pending over 12 h,
  signatures not sent to OpenTimestamps after an hour, a venture the witness hasn't checkpointed
  in 3 days, drafts waiting a week to be signed, accounts with no orangecheck identity after 3
  tries), six headline numbers, 30-day bars for joins, sign-ins and records (`Bars.tsx`: hover or
  focus a day, "As a table"), identity coverage, the drafts pipeline, latest activity.
- people `/admin/people?q=&filter=`: search by name, email, id or did; filters everyone, active,
  email, orangecheck, no identity, suspended. `/admin/people/<id>`: account, keys, live sessions
  (end one), ventures signed for, drafts, their activity; acts: sign out everywhere, suspend or
  restore (not yourself), make their orangecheck identity.
- ventures `/admin/ventures`: each register's counts and freshness; hide from or list in
  `/ventures` (the page and register stay public); drafts in progress.
- register `/admin/register`: anchors confirmed, pending and unsent; how long Bitcoin took; the
  witness per venture; run the cron's jobs now (`JOBS` in `web/server/admin-acts.ts`).
- activity `/admin/activity?family=&actor=&before=`: the audit log in words (`Describe.tsx`).
- system `/admin/system`: sign-ups open or closed (`cohold.settings` `signups_open`; closed refuses
  every new account by email, passkey or orangecheck, existing ones still sign in), the notice on
  every page (`notice`), and which integrations are on.
- acts: `POST /api/admin {op, ...}` (`parseAct`, `runAct`), owner only, from a sign-in in the last
  hour (else 403 `not_fresh`), audited as `owner.<op>`. Suspended people (`people.suspended_at`)
  can't sign in and their sessions end. The operations console's `/api/owner` offers the same
  sign out, suspend, restore and sign-ups switch, and links to `/admin`.

## How to reach it

Start the dev server with a test owner, which wins over `.env`:
`OWNER_EMAILS=smoke-test-owner@example.com` added to the launch line in `../SKILL.md`. Sign in at
`/signin` as `smoke-test-owner@example.com` (the code is in `MAIL_DIR`), then open `/admin`. The
header shows "Admin" (wide screens) and `/home` shows "Owner's desk".

## How to check it

Static: `pnpm typecheck`, `pnpm lint`, `cd web && node --conditions=react-server --test
test/ops.test.ts` (the console side of suspend and the switch).

Runtime, in a browser as the test owner (proven 2026-12-11):
- every page above answers 200, with `document.documentElement.scrollWidth` 1440 at 1440 px and
  390 at 390 px, light and dark;
- System, "Put it up" with some words: `/` shows them in `.site-notice`; "Take it down" removes it;
- System, "Close sign-ups", then a new address's code is refused (no `auth.joined` row for it), and
  after "Open sign-ups" the same address joins;
- signed in as anyone else, `/admin` answers 404, `POST /api/admin` answers 404, and the header
  has no "Admin";
- signed OUT, every page's body holds no data, not just a 404 status:
  `for p in /admin /admin/people /admin/activity /admin/ventures /admin/register /admin/system; do
  curl -s localhost:$PORT$p | grep -oE "Ada Founder|Demo Co|p_[A-Za-z0-9]{14}" | sort -u; done`
  prints nothing (with the leak of 2026-12-11 it printed names and person ids).
Afterwards delete the test people (their orangecheck identities first, see `auth.md`).

## Gotchas

- A layout's `requireOwner()` alone is not enough: Next renders the layout and the page together
  and streams the page's data into the 404 it answers. Every page calls `requireOwner()` itself,
  and every reader in `web/server/admin.ts` does too (2026-12-11, found by orangecheck's review).

- `.tile` is the landing bento's class; the desk's numbers are `.kpi`. Desk classes live in
  `web/app/admin/admin.css`, loaded by the admin layout only.
- Screen-reader-only text inside a scrolling table escapes the scroll frame unless the frame is
  positioned (`.adm-table-wrap { position: relative }`): it widened the phone layout once.
- `/admin` isn't in the sitemap, so the deploy's page shots never see it: check it by hand as above.
