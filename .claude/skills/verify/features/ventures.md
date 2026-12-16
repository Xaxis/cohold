# Venture pages, votes and founder actions

The public face of a venture: its cap table, seats, clocks, charter, votes and updates, all
folded from signed records; plus the pages to propose, vote and act as a founder.

<!-- covers: page:/ventures, page:/v/[slug], page:/v/[slug]/act, page:/v/[slug]/p/[pid], page:/v/[slug]/propose, api:GET /v/[slug]/bundle.json, api:GET /v/[slug]/badge.svg -->

## Sub-features

- badge: `/v/<slug>/badge.svg` (`web/lib/badge.ts`) is the venture's seal, name, owners now and
  formed block as a standalone SVG (`?theme=dark`), cached ten minutes, any origin. The check
  section's "Show this register on your own site" (`EmbedBadge.tsx`) previews it and copies the
  linked `<img>` code. Check: `curl -s localhost:$PORT/v/demo-co/badge.svg | head -c 200` answers
  `<svg ... aria-label="Demo Co.: a register on Cohold, 2 owners · formed at block ...">`.
- page: `/v/<slug>` opens with a register head: "Register No." and "Live at block", the name as the
  page's `<h1>` with its tagline and who signed it at which block, its turning seal (drawn from its
  formation id by `web/lib/seal.ts`), one bar split by holding, a row of facts and links to the
  sections. Below comes a ledger of sections (numbered in the markup, not shown), each a
  `<section>` with its `<h2>`:
  - 01 "Who owns it": the ownership ring (`OwnershipRing.tsx`; solid is vested, pale still
    vesting) and the owners table, which becomes stacked rows on a phone;
  - 02 "On the clock": a tape of what falls due next;
  - 03 "Votes": each vote as its rule's hundred dots against its count's, with a rubber stamp
    (passed, failed, open);
  - 04 "Founders": each seat as a track through its term, with the renewal window hatched;
  - 05 "Updates", as letters;
  - 06 "The charter": every decision rule drawn small ("Who decides what, at a glance"), then the
    charter as a sheet;
  - 07 "Register": the records as a chain of seals;
  - 08 "Check it yourself": the browser's root and Cohold's as two seals that slide into one when
    they match (`SealLock.tsx`), the root as `p.hash`, "matches Cohold's" and the witness line;
  - 09 "Back <name>".
- time travel: the block ruler under the header (`web/components/Ruler.tsx`, sticky) is a range
  input labelled "As of" laid over the venture's life in blocks: records it signed, clocks due,
  votes, now. Moving it refolds the register at any block since formation; the sections follow.
- bundle: `/v/<slug>/bundle.json` is every record with its stamps and anchors
  (`cohold_bundle`, `venture`, `written_at_height`, `records`, `anchors`); anyone can fold it.
- propose: `/v/<slug>/propose` opens a vote (general, issue, amend with a redline, founder
  removal, appointment, milestone).
- vote: `/v/<slug>/p/<pid>` shows the count, drawn as the rule's hundred dots beside the
  count's, the ballots and the rule; signed-in holders vote;
  anyone records the result once it is decided. The title shows once (the record's summary
  leaves it to the page), and a closed vote tells a signed-out reader "Voting closed ... The count
  is final." instead of offering to sign in to vote.
- act: `/v/<slug>/act` lets a seated founder post an update, move to a new key, or resign.
- list: `/ventures` lists public ventures as lines of a register (number, seal, name and tagline,
  formed date), ending in a blank line "Your venture" that starts one.

## How to reach it

- `/ventures`, then a venture; the venture page links to propose, each vote and "Post or act".
- Keyboard, with the ruler focused (Tab to it; the keys do nothing elsewhere, WCAG 2.1.4):
  arrows move a day, `[` and `]` a month, `{` and `}` a year, `n` returns to now.

## How to check it

Static: `pnpm test` (fold, votes, seats, time travel in `protocol/test/fold.test.ts`).

Runtime, read only:

```sh
curl -s localhost:$PORT/v/demo-co | grep -o '<h1[^>]*>[^<]*'            # <h1 ...>Demo Co.
curl -s localhost:$PORT/v/demo-co/bundle.json | python3 -c "import json,sys;d=json.load(sys.stdin);print(d['cohold_bundle'],len(d['records']))"
node verify/cli.ts http://localhost:$PORT/v/demo-co | tail -8           # folds match the page
```

Runtime, writing: the smoke run opens a vote, casts both ballots and records the result;
`SMOKE_ACT=1` adds an update, a key change (co-signed by the other seated founders)
and a resignation, and checks `/v/<slug>` and `/v/<slug>/act` answer 200 for the founder.

Proves it when: the page's owners and the CLI's "Counting signatures still waiting"
fold agree, and the smoke run ends without an error.

## Gotchas

- New records show "pending" until Bitcoin anchors them (an hour or more); the page's
  provisional view counts them, the confirmed view does not.
- `/v/<slug>/act` answers 404 to anyone who is not a seated founder.
- The bundle is served `no-store`; a cached copy once hid a new proposal.
- A vote's yes share is measured against yes and no only, never abstentions (the fold, in
  `protocol/src/fold.ts`); the quorum counts abstentions. The captions follow the fold, and so must
  any new one.
- The certificate's owners are a `<ul>`: an `<ol>` would add list items that the flow's count of
  four on `/verify` (`main ol li`) would trip over.
- Status chips (`.pill`) and stamps (`.stamp`) are uppercased by CSS. Read them with `textContent`, never
  `innerText`, which returns "PASSKEY" for "passkey" (`tools/site/flow.ts` reads /key that way).
