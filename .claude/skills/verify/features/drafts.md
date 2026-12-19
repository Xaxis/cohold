# Drafts and invitations

A founder drafts a charter with defaults, live plain-language preview and lint, invites
co-founders, then freezes it into a formation record for everyone to sign.

<!-- covers: page:/drafts/[id], page:/invite/[token], page:/home, api:* /api/drafts*, api:POST /api/invites/accept -->

## Sub-features

- create: `POST /api/drafts {"name"}` returns the draft id; `/drafts/<id>` is the builder.
- edit: the builder autosaves with `PUT /api/drafts/<id>` 700 ms after the last change, one save
  at a time and in order, and takes in the stored draft it answers (a co-founder who joined, with
  their key). Only the newest save may say "Saved"; an edit undone while its save is on the way is
  saved again; while one is failing ("Not saved"), Lock stays off. A save that meets a lock made
  meanwhile answers 409 rather than cut the record being signed off from its draft. While anyone is still
  invited it reads `GET /api/drafts/<id>` when the tab comes back and every 20 s, so Lock opens
  without a reload. `GET` answers the owner and the draft's founders only (404 to anyone else).
- names: the one line (tagline) is at most 140 characters (`TAGLINE_MAX`, `lib/draft.ts`): longer
  can't be locked. A venture's address comes from `slugify` there: 3 to 40 of a-z, 0-9 and inner
  dashes, accents dropped ("Café Crème" is `cafe-creme`), never ending on a dash.
- lint: danger and warning findings show beside the clause they concern.
- invite: `POST /api/drafts/<id>/invite {"founder","email"}` mails a link to `/invite/<token>`
  and answers `{link, mailed}`; the builder says so plainly when `mailed` is false. Limited, for
  the site and the MCP tool alike (`inviteRules`): 20 invitations an hour per inviter, then 429.
  Mail to one address stops after 5 a day, whoever invites; the invitation and its link are still
  made (`mailed: false`), so nobody can block someone else's invitation.
- invitation: `/invite/<token>` opens with what the invitee would hold ("You'd hold 4,000,000
  shares (40% of the founders') as CTO, vesting over ...") and the register card of the draft
  (its seal drawn from the draft id, never the token), then the charter they'd sign.
- accept: `POST /api/invites/accept {"token","address"}` binds the invitee and one of their
  keys to a founder row. Only while the draft is being edited (409 once signing or formed).
- freeze: `POST /api/drafts/<id>/freeze` turns the draft into a formation record and
  answers its id; signing happens on `/r/<id>`. Locking a draft already out for signing answers
  that same record (the builder then offers "Review and sign the locked charter"); a draft that
  changed while being locked keeps no record and answers 409. An edit withdraws the locked record;
  once every founder has signed, an edit answers 409 instead.
- builder: beside the form, "The certificate, as it will read" draws the venture's share
  certificate live from the draft (name, tagline, founders, shares; "Not formed yet: a draft"),
  above the charter's text.
- home: `/home` is the member's desk: their seal and name, keys and sign-out in one line; until set
  up, a two-step path (name, signing key; a done step shrinks to a line marked "Done"), gone once
  both are done; records waiting for their signature as slips
  to `/r/<id>`; their ventures as register lines (a blank line to start one when none); charters in
  progress with a three-step meter. The owner also gets "Owner's desk".

## How to reach it

- `/home` (signed in), then "Start a venture"; `/drafts/<id>`; the emailed `/invite/<token>`.

## How to check it

Static: `pnpm typecheck`; protocol defaults and lint in `protocol/test/bundle.test.ts`.

Runtime: the smoke run (see `../SKILL.md`) drafts, invites Ben, accepts as Ben, freezes
and has both founders sign. Proves it when it prints the formation id and the venture
becomes public at `/v/<slug>`.

In a browser: open `/drafts/<id>`, change a founder's shares, wait a second, reload: the
change persisted. Under "Who decides what" each decision is one line (its dots and "a third take part, over half
say yes", the caption `ruleShort` in `web/lib/votes.ts` gives every rule on every page); a fresh draft shows no "changed" mark. Press Change on "Removing a founder without cause":
the editor reads the rule as a sentence ("For removing a founder without cause, more than two
thirds ..."). Press "Founders decide": the sentence changes, the line gains "changed", and a danger
finding appears. In an amendment
(`/v/<slug>/propose`), "changed" is measured against the venture's current charter.

## Gotchas

- Accepting an invitation on a draft that is already signing answers 409 "the founders
  are already signing this charter". Reopen the draft first (any edit by the owner does).
- Freezing withdraws nothing; editing a signing draft withdraws its record.
