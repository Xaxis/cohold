# Threat model

As of 2026-12-03, for Phase 1 including the fixes listed here (first written against a74ae02).
Patron backing has a short section of its own. Phase 2, raising from outside investors, is not
built; section 7 covers what it adds. Keep this file in step with `protocol/`: any change to who
must sign what, or to how time is counted, changes this model.

Each threat says what it is, how the design stops or limits it (with the code that does it), and
what remains. "What remains" is meant to be blunt. Several items are open weaknesses, each with a
suggested fix. Items marked **reproduced** were checked by running `fold()` on hand-built records,
the way `protocol/test/fold.test.ts` does. A fixed item says "Fixed:" and names the test that now
proves it, or says there is none.

## 1. Summary

Cohold's promise: anyone with a venture's public records and Bitcoin block headers can rebuild its
cap table, founder seats and votes, and check every signature and when it was made, without
trusting Cohold.

That promise rests on five things:

1. BIP-322 signatures by Bitcoin keys, in OC Stamp v1 envelopes.
2. OpenTimestamps proofs that each signature existed by a given block.
3. Block headers. Each must carry real proof of work. The server, the browser verifier and the
   CLI take a header only when mempool.space and blockstream.info both return it for that height;
   the CLI's `--headers` swaps in one source of your choosing, ideally your own node.
4. The fold in `protocol/src/fold.ts`, the same code on the server, in the browser and in the CLI.
5. Having all the records. The fold is only as complete as the bundle it is given.

For a venture whose charter names a publication witness, it also rests on that witness publishing
every signature it lists and keeping one chain of checkpoints (T5).

The largest open risks, most severe first:

1. **Withheld records (T5).** A record signed and anchored in private, then revealed later,
   rewrites history in any verifier that is given it, unless the charter names a publication
   witness (`docs/DECISIONS.md` D16). With one, the record counts only from when the witness
   lists it. Without one, one voter can undo a recorded result and every register entry after it.
   Charters made on cohold.space name its witness by default.
2. **The web build holds the keys (T13).** A malicious build can sign anything a passkey can sign,
   and one passkey read reveals that key for good.
3. **No recovery (T10, T14).** A lost key, or a lost domain, means shares can never move on the
   register again. With two founders the default registrar needs both, so one lost founder key
   also stops issues and key changes until owners vote.
4. **Only Cohold publishes (T12).** It can hide a record nothing yet depends on, refuse a record,
   or not anchor a signature, and nothing copies records anywhere else.
5. **Wrong keys in a formation (T18).** A stolen session or a forwarded invitation link can put
   the wrong key under a founder's name in a draft, and co-founders cannot tell.
6. **A lone founder is the registrar (T9).** In a one-founder venture, or under a charter that
   chooses threshold 1, one stolen founder key can move that founder's shares and seat for good.

Fixed since a74ae02: withheld records in ventures with a witness (T5), short vote windows (T3),
late consent ballots (T4), one founder key as the
registrar and the rekey dodge (T8, T9), unchecked headers in the server, browser and CLI (T16),
lost anchor submissions (T17),
most record spam (T20), invitations reopening drafts (T18), updates from former founders and two
lint gaps (T2, T8).

## 2. Assets

| Asset | Why it matters |
|---|---|
| A1. The register's truth | Who holds what, who sits in which seat, which charter version is in force, how each vote came out. The state root summarizes it (`protocol/src/root.ts`). |
| A2. Time | Anchor heights decide which entry comes first, whether a ballot was on time, when shares vest and when terms end. |
| A3. Signing keys | Passkey-derived keys, device keys and wallet keys. Whoever holds one can vote, propose and accept shares for its owner. |
| A4. Availability of records and proofs | A venture that cannot be fetched cannot be verified. Proofs that are lost cannot be recreated with the same time. |
| A5. Accounts and sessions | They decide who can draft, invite and attach keys, not what is true. |
| A6. Privacy | Emails, legal identities, which keys belong to whom, how each person voted. |
| A7. Agreement with the legal register | The company's legal stock ledger and the signed register must say the same thing, or the register misleads. |
| A8. The service | Sign-in, signing and verification while people need them, for example before a vote closes. |

Phase 2 adds investors' sats. Cohold never holds them (section 7).

## 3. Actors

| Actor | Can | Cannot | Trusted for |
|---|---|---|---|
| Founders | Sign the formation. Act as registrar by default. Propose, vote their shares, post updates, resign, issue shares where the charter lets founders issue. | Change the charter alone unless it says so. Take vested shares. Stop a vote from opening or being counted. | The charter they draft and the entity documents behind it. |
| Owners (holders) | Propose, vote by shares, record results, accept shares, ask to move to a new key. | Issue shares or change keys without the registrar. | Their own keys. |
| Registrar | Record issues and key changes (`registrar` in the charter). | Issue without authority. Block a proposal, ballot or resolution. | Recording ownership changes that the rules allow, promptly. |
| Cohold operator | Store records, collect signatures, submit anchors, decide which records are published, serve the app code, hold emails and sessions. | Forge a signature or an anchor. Change a record without changing its id. Make an honest CLI accept a wrong tally. | Availability, completeness of the bundle, timely anchoring, serving honest code. |
| Publication witness (cohold.space's witness key by default) | Sign checkpoints listing the signatures it publishes. Refuse or delay listing a record. Fall silent. | Sign records. Make a signature count before its own anchor. Backdate a listing without either signing two checkpoints after the same one or listing a signature it has not published (T5). | Publishing every signature it lists, keeping one chain, checkpointing within its grace. |
| A malicious or compromised web build | Anything the app's JavaScript can do while a person approves a passkey prompt (T13). | Use a passkey from another site. | Nothing. This is the threat. |
| Explorers (mempool.space, blockstream.info) | Answer the chain tip and the header at a height, or refuse to. | Change Bitcoin. Forge a header without mining it. | Tips, though the server takes the lower of two. For headers, only which block sits at a height, and by default both must agree; the CLI trusts its one source for that (T16). |
| OpenTimestamps calendars | Commit digests to Bitcoin, or fail to. | Backdate a commitment. | Committing on time (T17). |
| Connected apps (MCP clients such as Claude or ChatGPT, and their providers) | With a person's grant: read what that person can read, edit their drafts, invite co-founders, store unsigned records for them to sign; with the owner's grant, the owner tools (T22). | Sign anything. Act after the grant ends. See passkeys or keys. | What the person allowed, and keeping their tokens. |
| Outside attackers | Sign up, spam, phish, guess sign-in codes, try XSS and CSRF. | Sign as someone else without their key. | Nothing. |
| Infrastructure (Vercel, Supabase, the mail provider, the orangecheck sign-in service) | The same as the operator, for the part each runs. | Same as the operator. | Same as the operator. |

## 4. Trust boundaries

```
 signer's browser               Cohold (Vercel + Postgres)               public
 +---------------------+       +---------------------------+  digests  +------------------+
 | passkey PRF -> HKDF |stamps | records, stamps, proofs   |---------->| OTS calendars    |
 | key in memory only  |------>| published / withdrawn     |           |  -> Bitcoin      |
 | signs an OC Stamp   |       | people, sessions, drafts  |           +------------------+
 +---------------------+       +-------------+-------------+                    |
                                             | /v/<slug>/bundle.json            | headers, tip
                                             v                                  v
                               +---------------------------+           +------------------+
                               | verifier: CLI or browser  |<----------| explorer, or     |
                               | signatures, proofs, fold  |           | your own node    |
                               +---------------------------+           +------------------+
```

Not every "verified" on screen means the same thing:

| | Venture page root | `/verify` in the browser | `node verify/cli.ts` |
|---|---|---|---|
| Fold code from | Cohold's build | Cohold's build | Your checkout |
| Records from | Cohold | Cohold | Cohold, or a saved file |
| Signatures checked | No: the server lists who signed | Yes | Yes |
| Anchors checked | No: the server supplies heights | Yes: headers both explorers agree on, with proof of work | Yes: headers mempool.space and blockstream.info agree on by default, or one `--headers` source of your choosing, with proof of work |
| Tip from | Cohold's server | mempool.space | The header source, or `--at` |

Connected apps add a boundary on the account side: an app's provider (or a program on the
person's computer) holds a bearer token for the account, and a language model chooses which tools
to call, reading text that other people wrote. The token reaches only `/mcp`, never a signing key:
anything that needs a signature goes back to the person's browser as a `/r/<id>` link (T22).

The venture page's "matches Cohold's" (`web/app/v/[slug]/VentureLive.tsx`) proves that the
browser's fold agrees with the server's fold on the server's data. It does not check the data. Only
the CLI, run from a checkout you trust against headers you trust, is independent of Cohold.

## 5. Threats

### Time and order

#### T1. Pre-anchored alternative texts

**Threat.** An OC Stamp's id is the SHA-256 of a short message naming the record's hash, the
signer's address and a time. It does not cover the signature. If Cohold anchored stamp ids, a key
holder could anchor the ids of several alternatives early (a yes ballot and a no ballot, or two
competing register entries) without signing any of them. After a deadline they would sign the one
that suits them, and the early anchor would make the late signature look on time.

**Defense.** Cohold anchors a digest of the signature itself:
`sha256("cohold-sig:v1\n" + stampId + "\n" + canonicalSignature)` (`signatureDigest` in
`protocol/src/records.ts`). The signature is first put in canonical form (`canonicalSignature`,
called in `checkSignature` in `protocol/src/bundle.ts`), so one signature has one digest. An anchor
therefore proves that the signature existed by that block. Verifiers look proofs up by this digest
(`verifyBundle`), never by record or stamp id. The `signed_at` time inside a stamp is the signer's
own claim, and the fold never reads it.

**What remains.** This stops signing late. It does not stop signing early, twice: a signer can sign
and anchor both alternatives before the deadline and publish only one. See T4 and T5.

#### T2. Backdating and declared heights

**Threat.** Every record carries a `height`: the tip its signers say they saw. Nobody can backdate
an anchor, but anyone can write any height.

**Defense.**

- A declared height above the record's anchor is refused ("claims a height after the block that
  anchors it", in `fold` for the formation and in the register walk).
- A register entry's height must be at least that of the entry before it.
- An entry takes effect at the latest of: the block where its last required signature is anchored
  (`completion`), the previous entry's effective height, and its own declared height. So a low
  height never makes a record take effect early.
- Vesting, terms and deadlines are heights written in signed records, never clock times.
- The app writes the server's tip into every record it builds (`freezeDraft` in
  `web/server/drafts.ts`, `Propose.tsx`, `resolutionFor` in `web/lib/resolve.ts`).
- `createRecord` in `web/server/register/store.ts` refuses a record whose height is more than 12
  blocks below the tip or more than 1 above it, formations included. Ballots carry no height.
- A proposal's vote window counts from when it took effect, not from its declared height (T3).

**What remains.**

- Fixed: lint now warns when a grant's vesting starts more than about a week before its record
  (`vesting_backdated`, `lintGrants` in `protocol/src/lint.ts`) and says how many shares are vested
  on day one. The signing page shows it for formations, issues and issue proposals. Test: "vesting
  that starts long before the grant is pointed out with what it hands over"
  (`protocol/test/bundle.test.ts`). It warns; it does not refuse.
- The height check is Cohold's, not the protocol's. The fold still accepts any declared height down
  to the previous entry's, so a record that reaches a verifier some other way can be backdated that
  far. Since T3 is fixed, that no longer shortens a vote.
- An explorer that reports too high a tip makes new records permanently invalid (T16). The server
  now takes the lower of two explorers' tips, so both must lie, unless one is not answering.

#### T3. Short vote windows from a backdated proposal

**Threat.** The charter promises a vote stays open at least `voting.min_period_blocks` (default
1,008, about a week). The fold checks `closes >= height + min_period_blocks` against the proposal's
declared height, and refuses only a proposal that takes effect at or after `closes` (`validate`,
case `proposal`). On those checks alone, a proposer could declare an old height, sign late, and land
a few blocks before `closes`. Everyone else would then have those few blocks to sign a ballot and
get it anchored, which usually takes an hour or more. The proposer knows the proposal's id in
advance and can anchor their own ballot in time. Under the default charter, this let a 60% holder
amend the charter (which needs more than 75% of votes cast): the 40% holder's "no" was anchored
after the close and did not count.

**Defense.** The fold gives every vote the full period from the block it took effect (below), and
`createRecord` refuses a proposal whose height is far from the tip (T2).

**What remains.**

- Fixed: a proposal's effective close is `max(closes, effective height + min_period_blocks)`, set
  where `enact` opens the proposal in `protocol/src/fold.ts`. Ballots, deadline resolutions and
  consent resolutions all count against that close. The reproduction is now the test "a vote stays
  open the full minimum period from its anchor, whatever height it claims".
- With a witness, the period counts from when the proposal was both anchored and listed, so one
  kept private and shown later still gets its full period. Without one it counts from the anchor,
  not from when others could see the proposal, and a proposal anchored in private and revealed
  later (T5) arrives with part of its period already gone.
- The period is as long as the charter says. Lint warns below 144 blocks.

#### T4. Ballot equivocation and timing

**Threat.** A voter signs more than one ballot, votes late, or changes their mind.

**Defense** (`ballotsFor` and `onTime` in `protocol/src/fold.ts`):

- One ballot counts per voter: the earliest anchored. If two are anchored in the same block, the
  one with the lower record id counts. A ballot from an address with no weight at the snapshot is
  ignored, except a founder's when the rule is "every founder" or the decision needs founder
  consent: founders give consent as founders, not as owners.
- A ballot counts only if its anchor is at or before the proposal's effective close (T3).
  Unanchored ballots count only in the provisional view.
- A deadline resolution must list exactly the counting ballots and the recounted tally, or it is
  refused. Anyone may sign it; nobody can shade it.
- A consent resolution may list only counting ballots anchored at or before the close.
- The vote page warns that anchoring takes an hour or two (`Vote.tsx`).
- With a witness, a ballot's time in all of the above is the later of its anchor and the
  checkpoint that lists it (T5).

**What remains.**

- Fixed: a consent resolution that lists a ballot anchored after the effective close is refused
  ("ballot X was anchored after the vote closed", case `resolution` in `validate`). Before, holders
  of a majority of all votes could sign fresh ballots after the close and record a consent result.
  The reproduction is now the test "a consent result cannot count a ballot anchored after the
  close". A result can still be recorded any time after the close, from the ballots that were on
  time, and its action takes effect then.
- Changing your mind is still a coin flip. Calendars batch submissions, so two ballots signed
  minutes apart usually land in the same block, and the lower record id wins, not the first
  signed. Fixed: the vote page now says so and advises voting once, and the fold's note on the
  losing ballot names the rule. Neither has a test.
- Anchoring time is outside the voter's control (T17). A voter who signs near the close may miss it.
  With a witness a ballot needs two anchors by the close: its own, and that of the checkpoint
  that lists it. cohold.space signs that checkpoint at the next cron run, up to 10 minutes after
  the ballot is published, so its anchor can land a block or more later than the ballot's.
- A consent resolution may list ballots not yet anchored. The confirmed view refuses it until they
  are anchored, and for good if one anchors after the close. Its validity can still change as
  anchors arrive.
- Before the close, ballots can exist that nobody else has seen. With a witness, one counts only
  if the witness listed it by the close, so it cannot surface later and change the result; without
  one, it can (T5).

#### T5. Withheld records revealed later

**Threat.** The fold is a function of whatever records it is handed, and "earliest anchor wins"
assumes everyone sees every record. A signer can sign a record, anchor it privately at any
OpenTimestamps calendar, keep it, and reveal it later with its early proof.

- **Ballot rollback.** After a deadline resolution is recorded, a voter reveals a second ballot
  anchored before their published one, or a ballot from someone who seemed not to vote. The
  resolution no longer lists the counting ballots, so it is refused, and every register entry built
  on it falls away. **Reproduced:** one voter turned a resolved vote back into an unresolved one and
  removed the proposal opened after it.
- **Register fork.** Any owner can sign a proposal on the current head, anchor it, and keep it.
  Revealed later, its earlier anchor wins that slot in the register and orphans everything built on
  the other entry.

**Defense** (`docs/DECISIONS.md` D16, `witnessing()` in `protocol/src/fold.ts`,
`docs/specs/REGISTER.md` section 15). The charter names a publication witness. It lists each
signature it publishes in a signed checkpoint chained to its previous one, and a signature counts
from the later of its own anchor and the first checkpoint that lists it. A record kept private
counts only from when it is shown and listed: a ballot shown after the close does not count, and
an entry shown after its slot was filled is orphaned. cohold.space is the witness for every
charter made there (`WITNESS_KEY`; `/api/witness` gives its address). Its cron signs a checkpoint
for each such venture whenever signatures are published, and every 144 blocks with nothing new
(`checkpointAll` in `web/server/register/witness.ts`). The server's own checks stay:
`createRecord` refuses register entries that do not extend the current head (HTTP 409), ballots
for a vote that has closed, and any checkpoint sent to it (HTTP 403). D16 says why rules that look
only at anchors, such as a fixed ballot set or a challenge window, cannot close this.

**What remains.**

- Fixed: the ballot rollback and the register fork, for a venture whose charter names a witness.
  Tests in `protocol/test/witness.test.ts`: "with a witness, the same ballot counts only from when
  it was published: too late" and "a register entry kept private and revealed late does not take
  the slot it was signed for". The test "without a witness, a ballot kept private and revealed
  late undoes a resolved vote" keeps the old reproduction.
- A charter with `witness: null` is open to both attacks in full. Lint marks it danger
  (`no_witness`), and the venture page, `/verify` and the CLI say there is no witness.
- Without a witness there is a third: anyone who signed a record's body before its declared height
  and anchored that signature privately can reveal it later. The record's group then completes
  below its declared height, the fold refuses the entry ("it claims a height after the block that
  anchors it"), and everything built on it falls away; on a formation, the fold stops. One such
  signature is enough for a proposal (one holder) or a resolution (anyone). A witness prevents
  it, since a signature then counts from max(anchor, listing). Timing every signature from
  max(anchor, declared height) would close it for witness-less charters too; that changes the
  fold, so it waits for a protocol version.
- The witness must publish every signature it lists. One that colludes with a signer can list a
  hidden ballot early and publish it later; the ballot then counts from that listing. While the
  ballot stays hidden, every fold shows it as `unpublished`, and the venture page, `/verify` and
  the CLI warn. Once it is shown, nothing in the records proves it was hidden. Test: "a witness
  that lists a signature it keeps hidden shows as unpublished until it is shown".
- The witness must keep one chain. Two checkpoints after the same one are public proof it
  equivocated, but the fold still counts the earliest branch, so a branch signed and anchored early
  in private wins when shown. Test: "two checkpoints after the same one prove equivocation: the
  earliest counts". A unique index (`web/db/migrations/0003_witness.sql`) keeps cohold.space's
  overlapping cron runs from signing two.
- A witness can refuse to list a record, holding it back until it lists it or falls silent.
  Nothing proves a refusal: signed receipts (D16) are planned, not built.
- A witness silent for longer than its grace (1,008 blocks by default) stops counting for that
  venture for good. Signatures then count from their anchors, never from before the silence ran
  out, so the venture is back on anchors-only rules from there. Tests: "a silent witness stops
  counting, and never lets a record count from before that" and "a witness that never checkpoints
  is silent from formation plus its grace". No witness can be named in its place ("an amendment
  cannot change the witness").
- Fixed: one checkpoint that could not count used to end the chain, since every later one hangs
  from it: a proof that never completed, or an anchor below the height the checkpoint declared (a
  tip read too high, T16). Now a checkpoint counts from the earliest anchor among itself and its
  descendants, which commit to it by id, and its declared height never refuses it. Tests: "a
  checkpoint whose proof never completes delays its listings, and the chain goes on" and "a
  checkpoint counts from its anchor, whatever height it declares".
- A provisional fold shows a signature the witness has not listed yet as pending, dated by its
  record's height, and does not judge the silence since the last checkpoint.

**Next steps.** Signed receipts, so a refusal is provable; a way to change the witness or name
more than one (`docs/OPEN_QUESTIONS.md` item 11).

#### T6. Snapshot manipulation

**Threat.** Moving votes into place just before a vote opens, or after.

**Defense.**

- Weights are fixed when the proposal takes effect, from the register as it stood (`weightsAt`,
  called in `enact` for a proposal). Shares issued or moved later do not vote on it (test "votes
  bought after the proposal do not count").
- Issuing shares needs the `issue` rule (by default a holder vote: more than 50% of votes cast, 50%
  quorum), plus the registrar and each recipient (`requirementFor`, `validate`).
- Splitting shares over many keys gains nothing: votes follow shares, not heads.
- Super-voting without a sunset is a "danger" lint finding (`supervote_forever`).

**What remains.**

- The proposer picks the snapshot by choosing when to sign. If the charter lets founders issue
  without a vote (`decisions.issue.by = "founders"`, lint `founders_issue` is only "info"), founders
  can issue to themselves just before a vote they fear. Preemptive rights are written in the charter
  but not enforced by the fold.
- With `unvested_votes: true` (the default), unvested founder shares vote, including in a vote to
  remove that founder.
- A holder who moves to a new key after the snapshot votes that proposal with the key they hold when
  their ballot is anchored: once the move takes effect, the old key's ballot no longer counts, so a
  thief holding the old key can vote only before the owner moves (T9).
- Without a witness, a proposal anchored in private and revealed later (T5) takes its snapshot
  from its early anchor, which nobody saw coming. With one, it takes effect, and takes its
  snapshot, only once the witness lists it.

### Power

#### T7. Registrar censorship

**Threat.** The registrar refuses to sign.

**Defense.** The registrar gates only `issue` and `rekey` (`requirementFor` in fold.ts, `needsFor`
in `protocol/src/needs.ts`). A proposal needs one owner or seated founder, a ballot only its voter,
a resolution anyone, a resignation only the founder, a milestone only its named counterparty. So a
registrar cannot stop a vote, a removal, or an amendment that replaces the registrar.

**What remains.**

- Fixed: the default registrar is a majority of seated founders, as `docs/OPEN_QUESTIONS.md` item 9
  recommends (`threshold: "majority"` in `defaultCharter`, `protocol/src/defaults.ts`, resolved by
  `registrarK` in fold.ts). Before, it was any one founder.
- A registrar can refuse to record an issue that owners approved, and refuse key changes, including
  a holder's move away from a stolen key. With two founders and the default registrar, either one
  can refuse alone. The remedy is removing that founder or an amendment naming a new registrar,
  each a full voting period.
- With the default registrar, removing every founder leaves no registrar until an amendment names
  keys or a `founder_appoint` vote seats a founder again (REGISTER §8.7).

#### T8. Founders blocking their own removal

**Threat.** Founders keep their seats against the owners' will.

**Defense.**

- Defaults (`defaultCharter` in `protocol/src/defaults.ts`): removal without cause needs more than
  66.66% of votes cast with a 50% quorum; for cause, more than 50% with 33.34%. Neither needs founder
  consent. Terms lapse by themselves after about two years unless owners renew them (`advance`).
- Removal is a resolution, so the registrar is not needed.
- Lint marks these as danger: founders deciding removal (`founders_judge_themselves`), removal with
  or without cause needing every founder's consent (`removal_needs_consent`), founders renewing
  themselves (`self_renewal`), founders amending alone (`amend_by_founders`), and founders holding
  enough votes to block removal against the real cap table (`entrenched`). A formation or an
  amendment proposal with danger findings cannot be signed until the signer ticks that they read
  them (`SignPanel.tsx`, `web/app/r/[id]/page.tsx`).
- A removal or renewal follows the founder's seat across key changes: the fold keeps an ordered
  `rekeys` list (old address to new, with when each took effect) and follows it at validation, at
  resolution and at enactment.
- Losing a seat never takes vested shares.

**What remains.**

- Fixed: the rekey dodge. A founder facing removal could move to a new key before the result was
  recorded; the resolution was then refused ("that founder no longer holds a seat"), and owners had
  to start over, a full voting period each time. Removals and renewals now follow the seat through
  `moved` and `current()`, and with two or more founders the founder cannot sign the rekey alone
  (T9). The reproduction is now the test "a founder cannot dodge a removal vote by moving to a new
  key".
- Fixed: a removed or resigned founder can no longer post updates. An update counts only if a
  signer was seated at the update's anchor height, using seat spans in fold.ts that follow rekeys
  and close when a seat ends (`keptUpdates`, since 450d48d). The reproduction is now the test
  "an update counts if its signer held a seat when Bitcoin dated it, across key changes".
- Fixed: `removal_needs_consent` checks `founder_remove_cause` too (test "removal for cause that
  needs the founder's own consent is dangerous too"), and the signing page lints the new charter in
  an amendment like a formation's.
- Lint warns; it never blocks. A charter that entrenches founders is valid if everyone signs it.
- Without a witness, a founder who votes can roll back a removal result with a withheld ballot
  (T5). With one, that ballot counts only from when it is listed, after the result.

#### T9. Key compromise and rekey

**Threat.** Someone steals a signing key.

With a holder's key, a thief can vote (if they vote first, their ballot counts), open proposals,
record results, confirm milestones the holder is counterparty to, and ask to rekey, which needs the
registrar.

With a founder's key, a thief can also post updates while the seat lasts, sign issues the founders
authorize, and resign the seat, which under the default `on_leave: cancel_unvested` cancels the
founder's unvested shares at once and for good. Where that founder alone makes up the registrar,
the thief can also move the founder's shares and seat to the thief's own key, signing as old key,
new key and registrar. The founder cannot move them back: that needs the thief's key.

**Defense.**

- A rekey needs the old key, the new key and the registrar (`requirementFor`, case `rekey`). The
  default registrar is a majority of seated founders (`registrarK`), so with two founders both must
  sign a rekey or an issue, and a thief with one founder key needs another founder. For a holder
  who is not a founder, a thief also needs the registrar.
- Once a founder moves away from a stolen key, updates the old key signs no longer count: an update
  counts only if a signer held the seat when Bitcoin dated it (seat spans in fold.ts, T8).
- Every signature is public and dated, so misuse is visible to every verifier.
- The honest app never stores passkey keys and never sends any key anywhere (T13 to T15).

**What remains.**

- Fixed: the default registrar was any one founder, so one founder key could rekey alone. It is now
  a majority of seated founders (`threshold: "majority"`, `registrarK` in fold.ts, set in
  `protocol/src/defaults.ts`). The test "rekey moves holdings and the seat, and needs the registrar"
  now shows one of two founders' keys is refused.
- In a one-founder venture that founder is the whole registrar, and a charter can still choose
  threshold 1. Lint does not flag either.
- Fixed: the key being moved no longer counts toward the registrar for its own rekey. The other
  seated founders must supply a majority among themselves (`registrarGroupFor` in fold.ts); a lone
  founder still signs for themself. Test: "a founder's own key does not count toward the
  registrar for their own rekey" (`protocol/test/regressions.test.ts`).
- Fixed: a rekey now reaches votes already open. The new key casts the weight the old key held at
  the snapshot, and a ballot from the old key anchored after the rekey takes effect does not count
  (`keyAt` in fold.ts; regressions #10). So moving away from a stolen key also takes its votes.
- No recovery record when the owner no longer has the old key (T10).
- A passkey key cannot be rotated in place: the same passkey always gives the same key, so a leaked
  key stays leaked until the holder rekeys.

#### T10. Lost keys

**Threat.** A holder loses their only key: a passkey deleted or not synced, a browser's storage
cleared, a wallet lost.

**Defense.** Synced passkeys survive the loss of one device. Device keys can be exported as hex on
the key page. A person can add several keys.

**What remains.** A rekey needs the old key's signature, and no other record moves shares. A holder
who loses their only key can never move their shares on the register again. A founder who loses
theirs cannot act as registrar, resign or post updates. If the registrar can no longer reach its
threshold without them (a lone founder, or one of two under the default majority), issues and key
changes stop until owners remove that founder or amend the registrar. Legal ownership is
unchanged, so the legal and signed registers drift apart (T21). Fix: a recovery path, for example a
rekey signed by the registrar under an owner vote, with a waiting period in which the old key can
object.

#### T11. Sybils, fake backers and impersonation

**Threat.** Fake people inflate a venture's support or ownership, or someone poses as someone else.

**Defense.**

- Votes follow shares, so extra keys add no votes.
- Nobody can be named in a venture without signing: a formation needs every founder and every
  recipient (`needsFor`), an issue each recipient, a rekey the new key.
- New accounts by key: 10 an hour per network, 300 an hour in total (`keySignIn` in
  `web/server/auth/keys.ts`).
- A venture's identity is its formation record id; slug and name are labels.

**What remains.**

- Founders can issue shares to keys they control and label them as other people. Names on records
  are display names nobody checks. Legal identity is meant to live off chain, but today
  `register_ref` is always empty (`formationFrom` in `web/lib/draft.ts`). The "owners" count on a
  venture page counts addresses.
- Anyone can form a venture with any name, including a real company's. Entity details in a
  formation are the founders' claim.
- Patron and imported supporter counts have their own limits (section 6).
- Phase 2 needs eligibility checks and related-party disclosure, so that friends and sock puppets
  cannot fake a raise minimum (`docs/research/SETTLEMENT.md` section 8).

### Data

#### T12. Data availability: Cohold disappears or hides records

**Threat.** Records exist only where someone keeps them. Cohold could go dark, lose its database or
quietly leave records out.

**Defense.**

- `/v/<slug>/bundle.json` serves every published record, stamp and proof, with
  `Access-Control-Allow-Origin: *` and `Cache-Control: no-store` (`bundleOf` in
  `web/server/register/store.ts`, headers in `web/next.config.ts`). The venture page links to it.
- The CLI verifies a saved file as well as a URL, at any height (`--at`) and against your own node
  (`--headers`).
- A record's id is the hash of its bytes and each signature commits to those bytes, so any copy is
  as good as the original.
- Some omissions show: a resolution listing a hidden ballot is refused, and entries built on a
  hidden entry are not applied.
- In a venture with a witness, the witness's checkpoints are a signed, anchored list of the
  signatures it published. A bundle that leaves out a listed signature shows it as `unpublished`
  (T5).

**What remains.**

- Only Cohold publishes. Nothing copies records anywhere else (Nostr publication is planned, not
  built: `docs/OPEN_QUESTIONS.md` item 7), and nobody is prompted to keep a copy.
- Cohold can hide a record without a trace when nothing later depends on it: a ballot before the
  result is recorded, the newest register entries, an update. As the witness, it does so by never
  listing the record; only a record it has listed and then left out shows. Without a witness, a
  bundle carries no signed or anchored statement of what it contains.
- If Cohold goes dark, its witness falls silent too. After the grace (1,008 blocks, about a week,
  by default), every venture it witnessed is back on anchors-only rules from that point, so a
  record kept private across it can again be shown late and count. Nobody can take over as
  witness: the charter fixes it.
- Cohold decides what is published (`published_at` and `withdrawn_at` in `cohold.records`), can
  refuse a record (`createRecord`), and can decline to anchor a signature so a ballot misses its
  close. Signers cannot submit a proof of their own today.
- Records still collecting signatures are not in the bundle.
- Pending proofs live only in Cohold's database and at the calendars. If both are lost, so is the
  anchor.
- Continuing a venture without Cohold needs another tool to collect signatures and publish. The
  fold does not care who publishes, but no such tool exists.

**Fix.** Nostr publication of every record and stamp; signed witness receipts and a way to name a
new witness (T5, `docs/DECISIONS.md` D16); accepting a signer's own OpenTimestamps proof for their
digest; prompting every member to keep their bundle.

### Clients and keys

#### T13. A malicious or compromised web build

**Threat.** In practice the web app holds the keys. Whoever controls what cohold.space serves (an
attacker with deploy access, a poisoned dependency, a hostile operator) controls the code that asks
the passkey for its PRF output and derives the key.

A bad build can:

- Sign any record the person's key may sign while the person approves a passkey prompt for
  something else: a ballot the other way, a proposal, a resignation, a milestone, a formation
  naming the person, or a rekey to the attacker's key (for a founder, once enough founders approve
  prompts to make up the registrar, by default a majority).
- Read the derived key and send it away. The key is a pure function of the passkey and a fixed salt
  (`keyFromPrf` in `web/lib/keys.ts`), so one read gives it away for good. Device keys sit in plain
  text in `localStorage` (`cohold.device-keys`) and need no prompt at all.
- Show one thing and sign another. The "exactly what your key signs" panel and its check that the
  signed stamp id equals the one shown (`SignPanel.tsx`) come from the same build.
- Lie in the browser verifier, which it also serves.

**What limits it.**

- The honest build derives the key for each signature inside `go()` in `SignPanel.tsx` and never
  stores or sends it.
- The passkey is bound to the host (T14), so a phishing site cannot derive the key.
- A strict content security policy with a fresh nonce per request (`contentSecurityPolicy` in
  `web/proxy.ts`): only scripts the app renders run, `connect-src` allows only the site and two
  explorers, no framing. This stops injected scripts, not a bad build.
- Every signature is public, so the CLI, run from a trusted checkout, shows what was signed. That
  catches a bad build after the fact; it cannot undo a signature.
- Each page names the commit it was built from (`<meta name="cohold-build">`, also in
  `/api/health`), and `tools/site/deploy.sh` deploys only the committed tree.
- Against a hostile server feeding an honest build, the exact-bytes panel works: the browser builds
  the stamp from the very body it shows.

**What remains.** No subresource integrity, no reproducible build, nothing that proves the served
JavaScript came from the named commit. The operating system's passkey prompt says nothing about
what is being signed. Wallet users sign an id they cannot read (T15).

**Next steps.** A separate signing origin serving a small, pinned bundle (it can keep the rpId
`cohold.space`, so keys do not change); subresource integrity and reproducible builds so anyone can
compare the served code with a commit; a CLI command that prints a record's summary and stamp id
for checking before signing; hardware wallet signing that shows at least the record's hash on the
device; device keys out of `localStorage`.

#### T14. Passkey loss and rpId binding

**How the key is made.** `HKDF-SHA256(PRF output, salt "cohold/v1/signing-key", info "secp256k1")`,
where the PRF input is `sha256("cohold/v1/prf")` (`web/lib/keys.ts`). The passkey is created with
`rp.id = location.hostname` and later requested with the same rpId.

**Threat.** WebAuthn binds a passkey to its rpId, and the key depends on the passkey. So:

- A key made on one host cannot be derived on another. Keys made on `localhost:4710`, on a preview
  URL or on the project's `*.vercel.app` production alias are different keys from those made on
  `cohold.space`, and cannot be recovered there. `www.cohold.space` and the `vercel.app` alias
  redirect to the apex, so in production only local and preview runs make such keys.
- If `cohold.space` is ever lost or renamed, no passkey key can be derived anywhere.
- Synced passkeys (iCloud Keychain, Google Password Manager) give the same key on a person's other
  devices. A passkey on a hardware security key, or one that does not sync, is lost with its device.
  PRF support differs by platform (`docs/research/SETTLEMENT.md` section 7).
- Any origin under `cohold.space` may use the rpId `cohold.space`. A subdomain that is taken over,
  or pointed at a third-party host, could ask a person's passkey for its PRF output and derive their
  key. The person would still see a passkey prompt.

**Defense.** The rpId keeps other sites from deriving keys. A passkey without PRF is refused, and
the page offers a device key instead.

**What remains.**

- There is no export or backup for passkey keys; the key page tells people there is nothing to
  write down. With no recovery record (T10), losing the passkey or the domain loses the shares on
  the register.
- Fixed: pages answer only on the host in `PUBLIC_ORIGIN`. The `vercel.app` alias and deployment
  URLs redirect every page to `cohold.space` before any key can be made there
  (`web/server/canonical.ts`, `web/test/canonical.test.ts`), and each deploy checks the redirect.
  APIs still answer on any host; none of them makes keys.
- People should be pushed to add a second key: another passkey on another platform, or a wallet key.
- Never point a `cohold.space` subdomain at a host Cohold does not control.

#### T15. Device keys and wallet keys

**Device keys.** Random, kept in plain text in `localStorage`, readable by any script that runs on
the origin and by extensions with page access, and gone when site data is cleared. The key page can
export them as hex.

**Wallet keys.** The person signs the stamp id in their own wallet and pastes the BIP-322 signature;
the private key never touches Cohold. But the wallet shows only 64 hex characters, so the person
signs blind unless they recompute the id. A phishing page can show the stamp id of a real Cohold
record, say a rekey to the attacker, and ask the person to "sign to verify". Wallet-key sign-in has
the same relay risk: a fake site can pass along Cohold's "Sign in to cohold.space" statement.

**What remains.** Ship an inspect tool (CLI or a static offline page) that prints a record's summary
and stamp id from its bytes, and tell wallet users to sign only ids they computed themselves.

### Outside sources

#### T16. Explorer and header-source trust

**Threat.** Anchor heights rest on block headers. Proofs are checked by `verifiedAnchor` in
`@orangecheck/stamp-ots`, through `otsAnchorCheck` (`protocol/src/anchors.ts`) and in
`upgradeAnchors` (`web/server/register/anchors.ts`). For each Bitcoin attestation it fetches the
header at that height and compares its Merkle root with the proof's. On its own, that is the whole
check. A lying or compromised explorer could return a made-up header with any Merkle root, so any
proof would verify at any height it picks, or a real header from another height, which moves an
anchor in time. Either would let someone backdate a ballot or a register entry.

The tip also comes from explorers: the server's (`tipHeight` in `web/server/chain.ts`), the browser
verifier's (mempool.space) and the CLI's (the header source, unless `--at` is given).

**Defense** (`protocol/src/anchors.ts`).

- `powProblem` and `provenHeaders` check each header's proof of work: its hash must meet the target
  in its `bits`, and that target must be at least as hard as `MIN_DIFFICULTY` (5 × 10^13). A made-up
  header needs real mining. `otsAnchorCheck` wraps whatever source it is given with this check.
- `agreeingHeaders` asks two independent explorers (`DEFAULT_HEADER_APIS`: mempool.space and
  blockstream.info) and takes a header only if both return the same bytes for that height. If
  either has no block there yet, the answer is "not yet"; if they differ, the lookup fails. So one
  liar cannot serve a real header from another height.
- `checkedHeaderSource` combines both. The server's anchor cron, the browser verifier
  (`web/app/verify/Verifier.tsx`) and the CLI (`verify/cli.ts`) use it with both explorers; the
  CLI's `--headers` names one source to use instead. The CLI's tip is also the lower of the two.
- `tipHeight` asks both explorers at once and takes the lower tip, cached a minute, each answer
  above 900,000. `createRecord` refuses heights far from that tip (T2).
- Proofs are kept, so a later check against honest headers exposes any lie.

**What remains.**

- Fixed: headers were trusted whole. The checks above are tested in `protocol/test/anchors.test.ts`
  against real mainnet block 900,000, including "a wrapped source refuses a forged header and passes
  a real one" and "two sources must return the same header for a height, or the lookup fails".
- Both explorers colluding, and mining one header at no less than the floor difficulty for each
  anchor they forge. Nothing checks that a header links to its parent or to a known chain.
- Either explorer refusing to answer, or being down or rate-limited, leaves anchors unconfirmed in
  the browser verifier and on the server until both answer. It never forges or moves one.
- With `--headers`, the CLI asks that one source. It checks proof of work, but nothing checks which
  height a header sits at, so point it only at a node you run.
- Tips are still trusted. If one explorer is not answering, the server takes the other's tip alone,
  and a tip too high makes new records invalid for good (T2). A tip too low no longer shortens a
  vote (T3). The browser verifier takes mempool.space's tip alone.

#### T17. OTS calendar trust

**Threat.** Calendars aggregate digests and commit them to Bitcoin. A calendar can delay, drop or
lose a commitment.

**Defense.**

- A calendar cannot backdate: the proof ends in a block header and verifiers walk it themselves.
- Calendars see only signature digests, never record content.
- Cohold submits each digest to the library's default calendars (two run by the OpenTimestamps
  project, one by a third party) and needs one to accept within 8 seconds (`submitAnchor`). A cron
  every 10 minutes resubmits failed submissions (below) and upgrades pending proofs
  (`upgradeAnchors(40, 300)` in `web/app/api/cron/anchors/route.ts`, scheduled in
  `web/vercel.json`).

**What remains.**

- Fixed: a failed submission used to be logged as retried, but nothing retried it, so the signature
  silently never anchored. Now `submitMissing` in `web/server/register/anchors.ts` resubmits the
  digest of every stamp that has no `cohold.anchors` row, oldest first, 20 per cron run. There is
  no automated test for it. A retry waits for the next cron run, so a ballot signed near its close
  can still miss it.
- Proofs that stay pending too long are not resubmitted. One accepting calendar is enough; if it
  never commits, the proof never completes.
- How long anchoring takes depends on calendars and fees, typically one to a few hours, not on the
  voter.
- The cron takes 40 proofs a run, never-checked ones first, so a flood of new stamps delays
  confirmation of older ones (T20).
- A witness checkpoint is a signature like any other and needs its own anchor. One whose proof
  never completes counts from the next checkpoint's anchor instead (T5), so its listings are late
  by up to a day, the heartbeat; if every proof stops completing, the witness falls silent.

### Accounts

#### T18. Session and sign-in attacks

**Email codes** (`web/server/auth/codes.ts`, `flow.ts`, `limits.ts`, `browser.ts`). Six digits, ten
minutes, one use, five wrong tries per code. Only an HMAC of email and code is stored. A code
belongs to the browser that asked for it (the asker cookie): guesses from elsewhere cannot spend
it, and requests from elsewhere cannot replace it. Browsers the person has not signed in on share a
ceiling per address: 5 codes an hour and 10 a day, 10 wrong guesses an hour and 20 a day. Each
network prefix gets 20 codes and 50 guesses an hour, and there are 300 codes an hour in total. A
browser the person has signed in on before carries an HMAC'd device cookie and has its own budget,
so strangers cannot lock them out. Brute force: 20 guesses a day at one in a million each is about
one in 50,000 a day, or about 0.7% after a year of nonstop trying, and each attempt mails the
victim a code.

**Sessions** (`sessions.ts`). 32 random bytes in a `__Host-` cookie, `HttpOnly`, `Secure`,
`SameSite=Lax`. Only the SHA-256 is stored. Idle expiry 14 days, hard expiry 60 days: the
database renews the idle time on use and ends an idle session, and the cookie lasts the full 60
days (a cookie set once can't follow the renewals, so it used to end active sessions at day 14). The proxy
remembers live sessions for 30 seconds; handlers check again.

**orangecheck sign-in** (`oc.ts`). The token must be issued for this site's origin (audience),
carry a revocation handle, and meet the project's "who can sign in" rule (`checkSignInRule`). It
works once: its `jti` is stored until it expires (`cohold.oc_tokens`) and a replay is refused.
After use Cohold revokes it with the provider, so a copy is worthless. An identity maps to one
account by its did alone (`oc-decide.ts`), never by an email or a name, so nobody can set up an
account for someone else's first sign-in. Linking or unlinking it, and minting a claim link for
the Connect identity, need a session from the last ten minutes; unlinking is refused when it is
the account's last way in.

The order is fixed (`oc-flow.ts`, from orangecheck's review of 2026-12-11): the decision and the
owner's gates (closed sign-ups, a suspended account) come first and leave the token unspent; the
token is then spent once, before any write; an orangecheck join is one insert that, racing another
join for the same identity, becomes a sign-in; and a link that changed nothing is refused rather
than starting a session for an identity the account doesn't hold. A link mails the account a
notice, as a new key does.

**Deleting an account** (`forget.ts`, `DELETE /api/me`). It needs a session from the last ten
minutes and the word "delete", so a stolen cookie that is days old can't do it, and an email account
is mailed a receipt. What a thief gains is small: deleting reaches only what Cohold keeps (email,
name, which keys are the person's, sessions, drafts, connected apps, sign-in history, the Connect
identity) and withdraws
unpublished records the account started. The register and the keys are untouched: a passkey makes
the same key again, so the person joins again and signs as before. The Connect identity is deleted
at orangecheck, or only detached if the person claimed it; when orangecheck can't be reached, the
hourly cron retries for 30 days from the `oc.connect_left` audit entry.

**Sign out everywhere** (`oc-ended.ts`). A session started by orangecheck keeps the token's
handle, audience and issue time. orangecheck's list of ended handles for cohold.space is read once
a minute, signed with the project's secret: a session ended there is deleted here within about two
minutes. While the list can't be read, reads go on and writes answer 503, so an outage neither
signs people out nor lets an ended session keep changing things. Sessions from email or key
sign-in are not on that list and are unaffected.

**orangecheck Connect** (`connect.ts`, D17). Every account that doesn't sign in with orangecheck
gets an orangecheck identity, made from its random person id alone: no email, no name. The Connect
key lives only in server settings. A provisioning failure never blocks sign-in (it runs after the
response, and the cron retries with backoff). The identity never signs in to Cohold; claiming it
joins it to the person's own orangecheck account, whose did is different, so a claim gives no one
access to the Cohold account.

**The owner's desk** (`/admin`, `web/server/owner.ts`, `admin.ts`, `admin-acts.ts`). Only accounts
whose email or orangecheck did is in `OWNER_EMAILS` or `OWNER_DIDS` (server settings) open it;
for anyone else its pages and `/api/admin` are a plain 404. Every act needs a sign-in from the
last hour and a same-origin post, and is audited as `owner.<act>`. The desk can end sessions,
suspend and restore accounts, hide a venture from the directory, close sign-ups, post a site-wide
notice and run the cron's jobs. It cannot sign, edit or delete a record: the register only grows.
A taken-over owner account could lock people out or post a misleading notice until noticed; the
audit log and the operations console's own view of acts are how that would show.

**The owner's console** (`ops.ts`, `/api/owner`). Every request is HMAC-signed with a key held
only by Cohold's settings and the console, over its time, a fresh nonce, method, path and body. A
request over a minute old, with a nonce already used (`cohold.used_nonces`, shared by every server)
or with a bad signature gets a bare 401, compared in constant time. It can count people, find one
by id, email or name, and end someone's sessions and connected apps; it cannot read records, keys
or drafts, or change anything else besides suspending or restoring an account and opening or
closing sign-ups. A leaked admin key lets its holder read who has an account, sign people out,
suspend them and close sign-ups, until the key is replaced in both places. Events pushed to the
console carry hashed person ids, never emails. The visit tracker's three paths are rewritten to
the console in `proxy.ts`, which drops the visitor's Cookie header, so a Cohold session never
reaches it.

**Key sign-in** (`keys.ts`). A one-time statement naming the host and a nonce, valid ten minutes and
deleted when used. Adding a key needs that key's signature over a statement naming the person.

**CSRF and XSS.** Every JSON POST must carry an `Origin` equal to the site and must not be
`Sec-Fetch-Site: cross-site` (`readBody` in `flow.ts`); the proxy checks server actions the same way.
Pages get a nonce CSP with `strict-dynamic`, `object-src 'none'`, `base-uri 'none'`,
`frame-ancestors 'none'`, plus `X-Frame-Options: DENY` and `nosniff` (`proxy.ts`,
`next.config.ts`).

**What remains.**

- Partly fixed: adding a key now needs a session from the last ten minutes (`isFresh` in
  `sessions.ts`, checked on the challenge and on the add), and an account with an email is mailed
  each key added to it. A copied session cookie can no longer attach the thief's key. A stolen
  mailbox still can: a fresh email sign-in passes, and the notice lands in the thief's hands. The
  key could then accept an invitation or take the owner's founder row in a draft (`saveDraft`),
  and the formation would name it under the victim's name. Decision D11 is right that a stolen
  session cannot sign; it can still put the wrong key into what others sign. The rest of the fix:
  an existing key's signature to add another when there is one, and co-founders confirming each
  other's keys by another channel.
- Fixed: accepting an invitation used to reset the draft to editing even when founders were
  signing it or it had formed, leaving the old formation record collecting. `acceptInvite` in
  `web/server/drafts.ts` now refuses (409) unless the draft is still being edited, and saves only
  while it is. There is no automated test for it.
- Invitation links are bearer tokens. Whoever opens one first, while the draft is being edited,
  takes that founder row; the invited email is not checked against the person accepting.
- Spending the global ceiling of 300 codes an hour from many networks blocks email sign-in for new
  browsers for up to an hour (T20).
- Fixed: `/api/auth/challenge` needs no session and writes a row on every call; each network
  prefix now gets 120 an hour (`challenge-ip-h`).

### Privacy, availability and law

#### T19. Privacy

**Public, for good** (in every bundle and every copy of one): the venture's name; the entity's legal
name, jurisdiction, registration and document hashes; founders' names and roles; holders' display
names, addresses, share counts, classes and vesting; every ballot with its voter and choice;
proposal and update text; each signature's address and its `signed_at` time to the second; anchor
heights.

**Held by Cohold, not public:** emails, orangecheck ids, which keys belong to which person, session
IP prefixes and browser names, invitations, drafts, and the audit log, which keeps the full email on
sign-in events.

**Design choices.**

- Names on records are display names the holder chose, never legal names (`Issuance.name`).
- Legal identity belongs in a private register kept by the company, with only a salted SHA-256
  commitment on the record (`register_ref`). That register does not exist yet, and `register_ref`
  is always empty today.
- Passkey keys are fresh Taproot addresses that never hold coins, so they link to nobody's funds. A
  wallet key might, and then a person's holdings link to their coins.
- One address used in several ventures links them (`venturesOf` in `web/server/ventures.ts` does
  exactly that for the home page).

**Deleting an account** (T18) removes what Cohold holds about the person, except invitations other
people sent to their address, which stay with those people's drafts, the masked address and network
prefix the audit log keeps for each code request, and the sign-in limit counters keyed by the
address, which the hourly sweep drops within two days. It cannot reach anything public.

**What remains.** Published records cannot be erased, since anyone may hold a copy; the app should
say plainly what becomes public before anyone signs. Ballots are open: Delaware does not require
secret ballots for private companies (S48, `docs/research/LANDSCAPE.md` section F), but a public
record shows more than a stockholder-list inspection would. Audit log and session data have no
stated retention. See `docs/LEGAL_OPEN_QUESTIONS.md`.

#### T20. Denial of service and spam

- **Record spam.** `needsFor` lets a ballot be published by its voter alone and a resolution by
  anyone. Before the fix, anyone who signed up could publish unlimited zero-weight ballots and
  invalid resolutions into any venture's public register, for good. Fixed, in `createRecord`
  (`web/server/register/store.ts`):
  - Rate limits: 60 new records per person an hour, 600 per venture an hour (`take` from
    `web/server/auth/limits.ts`).
  - `rehearse`: a ballot is refused if its vote is unknown or closed, or if the voter had no votes
    at the snapshot (a founder voting on a founders-only decision is allowed). Any other record is
    folded as if fully signed on top of the current register, and refused with 422 if the fold
    would raise an issue for it.

  What remains: records still collecting signatures are not public until complete, but they sit in
  the database. The check runs when a record is stored, not when its last signature arrives, so a
  record valid then can still be published and refused. A holder can publish many ballots on one
  vote; one counts, all stay in the bundle. There is no automated test for these checks.
- **Signature spam.** A signature used to be accepted from any key: it then sat in the record's
  public bundle, showed among its signers, cost an anchor submission, and went into the witness's
  next checkpoint. Enough of them between two runs would have pushed a checkpoint past the
  protocol's 10,000-entry limit and silenced the witness for that venture. Fixed in `addStamp`
  (`web/server/register/store.ts`): only a key the record asks for, or one that counts toward a
  group not yet met (`canSign`), may sign; anyone else gets 403.
- **Withdrawn records.** Posting a withdrawn record's body again used to clear its withdrawal, so
  anyone who had seen a charter its owner took back could revive it. A withdrawn record now stays
  withdrawn (409).
- **Invitation mail.** Each invitation mails a stranger from Cohold's address. The site's route
  had no limit (only the MCP tool did), so one account could send unlimited mail under a subject it
  wrote. Both now share `inviteRules` (`web/server/drafts.ts`): 20 invitations an hour per inviter.
  Mail to one address stops after 5 a day from anyone, but the invitation is still made and its
  link shown, so a stranger can't use the limit to block someone else's invitations.
- **Anchor queue.** 40 proofs per cron run, never-checked first: a flood delays real confirmations.
  Failed submissions are retried 20 a run, oldest first (T17).
- **Fold cost.** Each venture page view folds the register twice on the server with no cache, and
  parts of the fold are quadratic in the number of records.
- **Sign-in ceilings.** 300 codes and 300 new key accounts an hour, site-wide, can be used up.
- **Outside services.** If both explorers fail with nothing cached, `tipHeight` throws and venture
  pages and new records fail. The server and the browser verifier now ask both explorers for every
  header (T16). When either is down or rate-limited, the server confirms no new anchors, and in the
  browser signatures read as unanchored, so the confirmed state differs from the server's.
- **What helps.** Request bodies are capped (16 KB, 80 KB for records and drafts, in `signedIn` in
  `web/server/api.ts`); every field is parsed with bounds (`parseBody`); record creation is
  rate-limited and rehearsed (above); each instance opens at most 5 database connections.

#### T21. The signed register and the legal register

**Threat.** The signed register says one thing, the company's legal records say another, and a court
follows the legal records.

**How they drift apart.**

- The entity's own documents (certificate, bylaws, stock restriction agreements) differ from the
  charter. A formation can list document hashes (`Entity.documents`), and those documents should
  cite the charter's record id, but nothing checks either side.
- Transfers happen off the register. Phase 1 has no transfer record, so sales, gifts, estates and
  court orders leave it stale.
- A holder loses their key (T10): still the owner in law, frozen on the register.
- The fold cancels unvested shares the moment a seat ends. In practice companies usually hold a
  repurchase right under a separate agreement.
- Many charter terms are words the fold does not enforce: transfer lockup, right of first refusal,
  approved holders only, drag-along and tag-along, preemptive rights, report deadlines, conflict
  disclosure, liquidation rank, treasury limits. Spend, sale and dissolve votes record a decision;
  nothing moves. Fixed: `explain()` marks every sentence in the protections, treasury, transfers
  and exits sections `machine: false`, and `CharterText` shows each as "Kept by the company: Cohold
  does not enforce this one yet." The landing page no longer claims every rule is enforced. There
  is no automated test for it. Liquidation rank, written into the share class sentence, is still
  marked as enforced.
- Holder names and addresses, stockholder lists and post-issuance notices are not produced
  (DGCL 219, 224, 151(f): S48, S49).

**Defense.** Every affected holder signs the records that touch them. The formation can name the
entity and hash its documents. Free-text clauses are kept apart from machine rules in the charter.

**What remains.** Cohold does not yet say whether its register is the company's legal stock ledger,
and it should say so where people sign. Which record governs when they disagree is for counsel
(`docs/LEGAL_OPEN_QUESTIONS.md`, Q1 and Q13).

### Connected apps

#### T22. Connected apps (MCP and OAuth)

**What it is.** A person connects an app (Claude, ChatGPT, any MCP client) at `/mcp`. The app holds
an OAuth access token that acts as the person there. Four ways it goes wrong: the token is stolen;
the person is tricked into granting a hostile app (consent phishing); an honest app's model is
steered by text it reads (prompt injection); the grant outlives what the person meant.

**Defense** (`web/server/mcp/`, `docs/ARCHITECTURE.md` section 12).

- **Nothing can sign.** No tool touches a key, and the server has none. The prepare tools store an
  unsigned record exactly as the site's pages do (`createRecord`, `freezeDraft`), with the same
  checks and limits (60 new records an hour per person), and answer `/r/<id>`, where the person
  reads the record and signs it in their browser. A record nobody signs never counts. The worst an
  app can do is read the account, change the person's drafts (editing one being signed withdraws
  its formation record, so founders sign again), invite people by email (20 an hour through MCP),
  and queue unsigned records.
- **Tokens.** 32 random bytes, stored only as SHA-256. Access tokens last an hour. Refresh tokens
  rotate on each use and lapse after 30 days unused. A refresh token or a code used twice means
  someone else holds a copy: the grant ends with every token it issued (`token` in `oauth.ts`,
  `oauth.refresh_reused` and `oauth.code_reused` in the audit log). PKCE S256 is required and plain
  refused, so an intercepted code is useless without the verifier. Codes last five minutes, work
  once, and are bound to the app, the redirect URI and the challenge. Redirect URIs are registered,
  https or loopback http, and must match exactly (a loopback one on any port). Answers carry `iss`
  against mix-up attacks.
- **Ending a grant.** The person disconnects it on `/key`, or the app revokes it. Signing someone
  out everywhere (`endAllSessions`, also behind the owner's sign-out) ends all their grants.
  Suspension (`people.suspended_at`) is checked on every call and ends the grant. A grant allowed
  from an orangecheck session ends when orangecheck signs that session out. Connecting the same app
  again replaces the old grant.
- **Consent.** The page names the app as it named itself, says so, and shows the host the person
  returns to, the one part an app can't make up; it lists what the app may and may never do. It
  needs a sign-in from the last ten minutes (`isFresh`), so a link that lands in a browser with an
  old session asks for a sign-in first. A session cookie copied within its first ten minutes
  could still connect an app from a script (the Origin check stops browsers, not curl); one copied
  later can't. The
  answer is a same-origin JSON POST (`readBody`), so another site can't submit it, and
  `frame-ancestors 'none'` keeps the page out of frames. Owner tools take an explicit tick, only
  for the owner.
- **Scope.** `read`, `prepare` and `owner`; each request lists only the tools its scopes allow, and
  owner tools only while the person is still in `OWNER_EMAILS` or `OWNER_DIDS`.
- **Cross-origin.** `/mcp` and the OAuth endpoints answer any origin but take no cookie: a page on
  another site gains nothing a script couldn't do. A session cookie never authenticates `/mcp`.
- **Load.** 600 calls per grant an hour, one JSON-RPC message per request (batches are refused, so
  the limit counts tool calls); `verify_venture`, which reads public block explorers, 20 an hour
  per person; token exchanges 600 an hour per network; registrations 60 an hour per network, at
  most 5 redirect URIs and 2 KB, never on Cohold's own host, and apps nobody connected are swept
  after an hour. A spent refresh token is kept only 7 days, to catch its reuse.
- **Metadata documents.** An app may name itself by the https URL of a document it publishes
  (Claude and ChatGPT do), which Cohold fetches. So the fetch can't reach Cohold's neighbours or
  flood a site: only a public host by name (no address literal, no private, loopback or reserved
  address in its DNS answer), port 443, no redirects, 5 seconds and 10 KB, 60 fetches an hour per
  host and 2,000 in all, and a document read once is used for an hour. The document must name
  itself by the URL it came from, so its name and redirect URIs are vouched for by that host.
- **No open redirect.** Before consent an error is shown on the page with a link back to the app,
  never an automatic redirect: anyone can register an app, so a redirect would make
  `/oauth/authorize` bounce browsers anywhere.
- **Lifetimes.** A connection lasts at most 180 days however often it refreshes. Signing out
  everywhere also deletes codes not yet exchanged. Unlinking orangecheck ends the connections
  allowed from an orangecheck session. While orangecheck's list of ended sessions can't be read, a
  connection allowed from such a session may only read.
- **What's listed.** Records still collecting signatures are listed only to the person who made
  them or whose key they wait on, as on the site; the rest aren't public until complete.

**What remains.**

- Registered apps are unverified: any name, no review. The redirect host is the only real signal,
  and people skim. An app that names itself by a metadata document is vouched for by the host that
  serves it, but a hostile host can publish one too. Between Cohold's DNS check and its fetch, a
  host could change its answer to a private address; on Vercel's functions there is no private
  network of Cohold's to reach. A lookalike domain still gets a grant if the person allows it. It can read the account,
  including co-founders' emails in shared drafts, and send invitations; it cannot sign.
- Prompt injection: tool answers carry text others wrote (venture names, proposal text, updates,
  draft names). A model can be steered into preparing records or sending invitations. Every
  prepared record still needs the person to read and sign it on `/r/<id>`, which is the real check;
  invitations are bounded by the hourly limit, and each names the inviter.
- The app's provider sees everything the tools return. That is the person's choice, said on the
  consent page and on `/privacy`.
- A token is a bearer credential held by the app's provider. A breach there works until the access
  token expires, or until the next refresh: whichever of the thief and the app refreshes second
  trips reuse detection and ends the grant for both.
- A grant outlives the browser sessions it was allowed from (up to 30 days unused, 180 in all): only
  an explicit sign-out everywhere, a disconnect, a suspension or its age ends it.
- `verify_venture` runs on Cohold's server, so it is no more independent than the venture page
  (section 4). The tool says so and names the CLI.
- `owner_sign_out_person` doesn't act: it returns the person's page on the owner's desk, where the
  owner presses Sign out everywhere. A model reading text others wrote can't lock anyone out on
  that text's say-so. `owner_find_person` still answers with emails, so an owner who connects an
  app with the owner scope trusts that app's provider with them.

## 6. Patron backing

Patrons give sats over Lightning; gifts buy no shares and no say. The patron's wallet pays the
founders' own Lightning provider. Cohold only asks that provider for an invoice and, where it can,
whether it was paid (`web/server/backing.ts`, `web/server/lightning.ts`). Supporters of an OC Cosign
project can be imported. None of it touches the signed register.

- **Claiming someone else's supporters.** An import needs the Cosign project to link back to the
  venture.

- **The server fetches a host that users name.** The provider's host comes from founders, so every
  request goes through one guarded fetch (`web/server/lightning.ts`): https only, no redirects, a
  short timeout, a size cap, and private and local addresses refused at connect time.
- **False claims.** "Paid" means the founders' provider reported the invoice settled and returned a
  preimage that hashes to its payment hash. That is the provider's word: whoever made the invoice
  knows its preimage, so a provider the founders run themselves can mark any gift paid. Only the
  backer's wallet, which learns the preimage by paying, holds a receipt that proves anything.
  "Received" is a founder's word, and Cosign imports are Cosign's word. Pages must keep saying
  which is which, and never call a gift proven.
- **Redirected gifts.** Whoever sets the venture's Lightning address decides where gifts go. Who set
  it and when is stored (`lightning_set_by`, `lightning_set_at`).
- **Looking like investing.** Gifts next to a cap table can read as an offering. That is a legal
  question (`docs/LEGAL_OPEN_QUESTIONS.md`, Q8).

## 7. Phase 2: what raising adds

The design is in `docs/research/SETTLEMENT.md`. Its risk table (section 8) is the starting point.
Points that touch this model:

- **Funds at stake, never held by Cohold.** Each backer's lock needs the backer's key on every path.
  The venture's settlement key alone can only complete the all-or-nothing payment. The cancellation
  agent can only send sats back to the backer.
- **The browser wallet is the largest risk** (T13). A malicious build cannot move a lock before the
  refund height without the venture's or the agent's key, but it can race the refund after it.
  SETTLEMENT.md asks for a separate wallet origin, strict CSP, subresource integrity and
  reproducible builds before launch.
- **Cohold says "committed"** only after checking each backer's signed-input bundle against the
  raise terms. A hostile server could say it falsely, so backers' wallets and the agent must check
  for themselves.
- **Withheld records would touch money.** Raise terms, locks, the close record and issuances would
  join the register. A venture that raises should need a witness, and what T5 still leaves open
  (receipts, a witness that hides what it lists) should be settled first (`docs/DECISIONS.md`
  D16).
- **Sybils self-funding a minimum.** Eligibility checks, related-party disclosure and a public close
  record (SETTLEMENT.md section 8).
- **Who writes the register.** The research recommends one party with exclusive control of ledger
  entries, later a registered transfer agent's key (`docs/research/LANDSCAPE.md` items 3 and 4,
  S62 to S65). The `keys` registrar is the hook for it, and T7 to T9 then apply to that agent.
- **A private register** encrypted with OC Lock adds a key the company must not lose, and decides who
  can read holder identities.
- **Nostr publication** improves availability (T12) and adds metadata that relays can see.

## 8. Keeping this current

Update this file when record types change, when who must sign what changes, when time rules change,
and when key handling, sign-in or an outside source changes. When a weakness above is fixed, turn
its reproduction into a test in `protocol/test/`, describe the mechanism under "Defense", and mark
the item "Fixed:" in "What remains" with the test's name.
