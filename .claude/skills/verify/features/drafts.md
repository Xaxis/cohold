# Drafts and invitations

A founder drafts a charter with defaults, live plain-language preview and lint, invites
co-founders, then freezes it into a formation record for everyone to sign.

<!-- covers: page:/drafts/[id], page:/invite/[token], page:/home, api:* /api/drafts*, api:POST /api/invites/accept -->

## Sub-features

- create: `POST /api/drafts {"name"}` returns the draft id; `/drafts/<id>` is the builder.
- edit: the builder autosaves with `PUT /api/drafts/<id>` 700 ms after the last change.
- lint: danger and warning findings show beside the clause they concern.
- invite: `POST /api/drafts/<id>/invite {"founder","email"}` mails a link to `/invite/<token>`.
- invitation: `/invite/<token>` opens with what the invitee would hold ("You'd hold 4,000,000
  shares (40% of the founders') as CTO, vesting over ...") and the register card of the draft
  (its seal drawn from the draft id, never the token), then the charter they'd sign.
- accept: `POST /api/invites/accept {"token","address"}` binds the invitee and one of their
  keys to a founder row. Only while the draft is being edited (409 once signing or formed).
- freeze: `POST /api/drafts/<id>/freeze` turns the draft into a formation record and
  answers its id; signing happens on `/r/<id>`.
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
