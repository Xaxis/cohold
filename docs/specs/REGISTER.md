# The Cohold register: signatures, time and the fold

Status: protocol version 1. The reference implementation is `protocol/src/fold.ts`, with
`vesting.ts`, `needs.ts` and `root.ts`. Where this text and the code disagree, the code is the
reference; known gaps are listed under "Open issues" at the end. Record formats are in
[RECORDS.md](RECORDS.md), charter fields in [CHARTER.md](CHARTER.md). Vectors:
`protocol/vectors/refusals.json`, `seats.json`, `vesting.json`, `count.json` and `venture.json`.

MUST and MUST NOT mark rules the reference code enforces.

## 1. In one page

- A venture's state is a **fold**: a pure function of the verified records and a block height
  `at`. Same records, same `at`, same options: same state, on any machine.
- Cohold's clock is Bitcoin. A signature counts from the first block that anchors it
  ([RECORDS.md](RECORDS.md) section 9). A record is **complete** when every signature it needs is
  in. Its completion height is the anchor of the last signature it needed.
- Register entries form a chain through `prev`. Each entry takes effect at its **effective
  height**: the later of its completion and the previous entry's effective height (and never
  before its own declared height).
- If two entries name the same `prev`, the one that completed first wins; a tie goes to the
  lower record id. The loser is **orphaned**.
- Ballots and updates sit outside the chain. A ballot counts if its signature is anchored at or
  before the vote's close. Votes are weighed by a snapshot taken when the proposal took effect.
- A **confirmed** fold counts only anchored signatures. A **provisional** fold also counts
  signatures still waiting for an anchor, as if anchored at `at`, so people can see what is about
  to happen.
- The **state root** is the SHA-256 of a canonical summary of the state. Two verifiers agree on a
  venture exactly when their roots match.

## 2. Inputs

The fold takes a list of verified records and options:

| Input | Meaning |
|---|---|
| `id` | The record id, computed from the parsed body. |
| `body` | The parsed body. |
| `signatures` | Map from signing address to that address's anchor height, or `null` if it has a valid signature but no anchor yet. Built by `verifyBundle` ([RECORDS.md](RECORDS.md) section 10). |
| `at` | The height to fold at. Nothing anchored after `at` takes effect. |
| `provisional` | `false`: unanchored signatures do not count. `true`: they count as if anchored at `at`. |

Inside the fold, a signature's **time** is its anchor height; an unanchored signature's time is
`at` in a provisional fold and infinity in a confirmed one; a missing signature's time is
infinity.

**Indexing.** Records are taken in input order. A second record with an id already seen is
skipped (its signatures are not merged). A record whose `venture` is not this venture's id is set
aside with the issue "belongs to another venture". Ballots are grouped by proposal, updates
collected, and register entries grouped by `prev`.

The input MUST contain exactly one formation record, counting duplicates, or the fold fails with
"expected exactly one formation record, found N".

## 3. Who must sign

A record's **requirement** is a list `all` of addresses that must each sign, plus groups that
each need `k` signatures from a set of addresses (or from anyone). The fold computes it against
the state at the entry's base height (section 5).

| Record | `all` | Groups |
|---|---|---|
| `formation` | Every founder and every holder of a formation issuance. | none |
| `issue` | Every seated founder if `authority` is `"founders"`, plus every recipient. | the registrar |
| `proposal` | none | 1 of: every address with votes at the base height, plus every seated founder. |
| `resolution` | none | 1 of anyone. |
| `milestone` | The milestone's named resolver. | none |
| `rekey` | `from` and `to`. | the registrar |
| `resign` | `address`. | none |
| `ballot` | Not checked by requirement: a ballot counts only if signed by its `voter` (section 10). | |
| `update` | Not checked by requirement: see section 13. | |

**The registrar group.** For `{ "by": "keys" }`: `k` = `threshold` of the named addresses. For
`{ "by": "founders" }`: of the currently seated founders, with `n = max(1, seated count)`, `k` is
`floor(n / 2) + 1` when `threshold` is `"majority"`, otherwise `min(threshold, n)`
(`registrarK`). With no seated founders the group is empty and cannot be met.

A `milestone` record for a milestone that is not in the named lot is refused with "no such lot
or milestone"; one for a milestone resolved by vote with "this milestone is resolved by a vote,
not a signature".

`needsFor(state, body)` in `needs.ts` computes the same requirement for an app that wants to
ask the right people, with labels such as "the registrar (a majority of seated founders)" or
"an owner or founder". It also covers ballots (the voter) and updates (any one seated founder).
For proposals it uses holders with votes at the state's height, which can differ from the fold's
base height. `missing` and `canSign` say who is still needed.

## 4. Completion

A record is complete under a requirement at height `C`:

1. If any address in `all` has not signed, the record is not complete.
2. `C` starts as the latest time among the `all` signatures.
3. For each group, collect the times of signers in the group (every signer, for "anyone"). If
   there are fewer than `k`, the record is not complete. Otherwise sort them ascending and raise
   `C` to the `k`-th smallest: the group is met when its `k`-th signature is anchored.
4. With no `all` and no groups, `C` is the time of an unanchored signature.

`C` may be infinity: everything is signed but something still waits for an anchor.

A record MUST NOT be anchored before the height it declares: if `C` is finite and below the
record's `height`, the record is refused with "it claims a height after the block that anchors
it". An entry is **provisional** when it has an unanchored signature from an address in `all`,
or any unanchored signature when it has groups.

## 5. The register chain

### 5.1 Formation

1. The formation MUST be signed by every founder and every formation holder, or the fold fails
   with "the formation record is not signed by ...".
2. If its completion is finite and below its declared height, the fold fails with "the formation
   record claims a height after the block that anchors it".
3. Its effective height is `max(completion, height)`. If that is after `at` (or infinite), the
   venture is not formed yet: the state has only the formation entry, `later` or `pending`.
4. Its issuances MUST pass the issuance checks (section 6.1) against the formation's charter, and
   no vesting may start more than 10 terms after the formation's height ("vesting starts
   implausibly far in the future"). Otherwise the fold fails with "the formation record is
   invalid: ...".
5. Every founder gets a seat: term 1, starting at the formation's declared height, ending
   `term_blocks` later. Lots are created with `issued_at` = the formation's height.

These failures are `FoldError`s: there is no venture to show.

### 5.2 Walking the chain

Start with `head` = the venture id, its effective height and its declared height. Repeat:

1. Take every register entry with `prev` = `head`. If there are none, stop.
2. For each candidate, in input order:
   1. Its `height` MUST NOT be below the head's declared height ("its height is lower than the
      entry before it").
   2. Its **base** is `max(head effective height, its height)`. If the base is at or below `at`,
      lapse every term that ends at or before the base (section 8.2).
   3. Compute its requirement at `min(base, at)` and its completion (section 4). Not complete:
      refuse with "not yet signed by A, B" when an `all` address is missing, else "no qualifying
      signature". Anchored below its own height: refuse (section 4).
3. Sort the complete candidates by completion, then by record id (ascending, as strings).
4. Take them in that order. For each, its **effective height** is `max(completion, base)`. Skip it
   if that is infinite or after `at`. Otherwise lapse terms up to it, then validate it
   (section 6). The first that passes is **chosen**. One that fails is refused with the reason.
5. If none is chosen, each complete candidate gets an entry: `pending` ("waiting for a Bitcoin
   anchor") if its effective height is infinite, else `later`. Stop.
6. Enact the chosen entry (section 7) and record it as `applied`. Every other complete candidate
   is `orphaned`: "another entry took this place in the register first".
7. The chosen entry becomes `head`, with its effective and declared heights. Repeat.

After the walk, lapse every term that ends at or before `at`.

**Entry statuses**

| Status | Meaning |
|---|---|
| `applied` | In the register, effective at `effective`. |
| `rejected` | Refused, with `reason`. Also listed under `issues`. |
| `orphaned` | Valid, but another entry on the same `prev` took the place. |
| `later` | Complete, but effective after `at`. |
| `pending` | Signed, waiting for an anchor. |

So effective heights never go down along the chain, and a record cannot take effect before the
height it claims. A record MAY claim a lower height than the block that anchors it (it was
written earlier); it MUST NOT claim a height below the entry before it.

## 6. Validation

Every check runs against the state just before the entry, at its effective height `e`. The
messages below are the exact `reason` strings.

### 6.1 Issuance checks

For a list of issuances at height `h` under a charter:

- Each `class` MUST be a class in the charter: "issuance N: there is no share class "c"".
- For each class, the shares outstanding at `h` (cancelled and forfeited shares do not count)
  plus the new shares MUST NOT exceed `authorized`: "class "c" would have N shares outstanding,
  more than the M authorized".

### 6.2 issue

- With `authority: "founders"`: the charter's `decisions.issue` MUST be `{ "by": "founders" }`
  ("this charter needs a holder vote to issue shares").
- With a resolution id as `authority`: there MUST be a proposal whose resolution is that id,
  enacted, with an `issue` action ("its authority is not a passed resolution to issue shares");
  that proposal MUST NOT already have issued ("the shares that resolution authorized are already
  issued"); and the record's `issuances` MUST equal the action's, as canonical JSON ("it does not
  issue exactly what the resolution authorized").
- The issuance checks pass at `e`.

### 6.3 proposal

- An action MUST match its decision: `amend` with `amend`, `issue` with `issue`,
  `remove_founder` with `founder_remove` or `founder_remove_cause`, `appoint_founder` with
  `founder_appoint`, `renew_founder` with `founder_renew`, `milestone` with `milestone`, `spend`
  with `spend` ("a X action cannot be decided as Y").
- The decisions `amend`, `issue`, `founder_remove`, `founder_remove_cause`, `founder_appoint`,
  `founder_renew` and `milestone` MUST carry an action ("a X proposal needs an action").
  `general`, `spend`, `sale` and `dissolve` may carry none.
- `closes` MUST be at least `height + voting.min_period_blocks` ("the vote must stay open at
  least N blocks").
- `e` MUST be before `closes` ("the proposal took effect after its own vote closed").
- `amend`: the new charter's version MUST be the current version plus 1 ("the amended charter
  must be version N"); a class with shares outstanding MUST NOT be removed; no class may
  authorize fewer shares than it has outstanding.
- `issue`: the issuance checks pass at `e`.
- `remove_founder`: the address, followed through key changes (section 8.6), MUST hold a seated
  seat ("that address holds no seat").
- `appoint_founder`: the address MUST NOT hold a seated seat ("that address already holds a
  seat").
- `renew_founder`: the address, followed through key changes, MUST have a seat ("that address
  has never held a seat") that is seated, or lapsed at the end of its current term ("only a
  seated founder, or one whose term just ran out, can be renewed"). `term` MUST be the seat's
  term plus 1 ("the next term is term N"). The proposal's `height` MUST be at least the term's end
  minus `renewal_window_blocks` ("the renewal window has not opened yet").
- `milestone`: the lot and milestone MUST exist ("no such lot or milestone"), be resolved by vote
  ("this milestone is resolved by its counterparty's signature"), and not be resolved yet ("that
  milestone is already resolved").
- `spend`: no checks.

### 6.4 resolution

- The proposal MUST be in the register before this entry ("no such proposal in the register
  before this entry") and not resolved ("that proposal is already resolved").
- `deadline`: `e` MUST be after the proposal's effective close (section 10.3): "a deadline
  resolution must come after the vote closes". `ballots` MUST be exactly the ballots that count
  (section 10): "it leaves out N valid ballot(s), e.g. ID" or "it counts N ballot(s) that do not
  count, e.g. ID".
- `consent`: each listed ballot MUST be its voter's counting ballot ("ballot ID is not its voter's
  counting ballot") and MUST be anchored at or before the effective close ("ballot ID was
  anchored after the vote closed"). The list may leave ballots out. The recount MUST pass ("a
  consent resolution is only valid once the yes votes carry it").
- The recount (section 11) of the listed ballots, with this basis, MUST equal `tally` in every
  field, `passed` included: "its tally does not match the ballots (recounted: ...)".
- If it passed and the proposal has an action, the action must still be possible at `e`: an
  `issue` passes the issuance checks; an `amend` is still the next version ("the charter changed
  since the proposal; this amendment is stale"); a `remove_founder` names a founder still seated,
  and a `renew_founder` one who still has a seat, both followed through key changes ("that
  founder no longer holds a seat").

A resolution that records a failed vote is valid: the tally says `passed: false` and nothing is
enacted.

### 6.5 milestone, rekey, resign

- `milestone`: not already resolved ("that milestone is already resolved"); `e` MUST NOT be after
  the milestone's deadline ("the milestone's deadline has passed").
- `rekey`: `from` MUST hold a lot or a seat ("the old address holds nothing here"); `to` MUST NOT
  hold a seated seat ("the new address already holds a seat").
- `resign`: `address` MUST hold a seated seat ("that address holds no seat").

## 7. Enactment

| Entry | Effect at `e` |
|---|---|
| `issue` | One lot per issuance, id `<record id>:<index>`, `issued_at` = `e`. With a resolution as authority, that proposal is marked issued. |
| `proposal` | Opens a vote: snapshot weights at `e` (section 10.1), the seated founders, `opened` = `e`, the effective close, and the decision's rule from the current charter. |
| `resolution` | Marks the proposal resolved with this resolution, `passed` from the tally. If it passed and has an action, enacts the action (below) and marks it `enacted`. |
| `milestone` | Records the milestone as resolved at `e`. |
| `rekey` | Records the move. Every lot held by `from` moves to `to`. A seat at `from` moves to `to` with its term and history; if seated, its seat span closes at `from` and opens at `to` (section 13). |
| `resign` | Ends the seat as `resigned` (section 8.3). |

**Actions**

| Action | Effect |
|---|---|
| `amend` | The new charter replaces the old, from `e`. Running terms keep their end. |
| `issue` | Nothing yet: a separate `issue` record with this resolution as authority creates the lots. |
| `remove_founder` | Ends the seat (followed through key changes) as `removed`; with decision `founder_remove_cause`, the lots' stop reason is `removed_for_cause` and there is no acceleration. |
| `appoint_founder` | A new seat at the address: term 1 from `e`, ending `term_blocks` later. |
| `renew_founder` | Renews the seat (section 8.4). |
| `milestone` | Records the milestone as resolved at `e`. |
| `spend` | Nothing: a passed spend is an authorization on the record. |

## 8. Founder seats

### 8.1 Terms

A seat has a term number, a start and an end height, and a status: `seated`, `lapsed`,
`removed` or `resigned`. Formation seats start at the formation's declared height; appointed
seats start at the appointing resolution's effective height. A term lasts the charter's
`term_blocks` at the time it starts.

### 8.2 Lapse

A seated seat whose term end is at or before the height the fold has reached ends at its term
end with status `lapsed`. Lapses are processed in order of term end, whenever the walk moves
forward (section 5.2) and at the end at `at`.

### 8.3 How a seat ends

When a seat ends at height `h` (lapse, removal or resignation), every lot the holder holds that
has a vesting schedule and has not stopped yet is stopped at `h`:

| Field | Value |
|---|---|
| `stop` | `h` |
| `stop_reason` | `lapsed`, `removed`, `removed_for_cause` or `resigned` |
| `accelerate_bp` | `accelerate_on_removal_without_cause_bp` for `removed`; 0 otherwise |
| `cancel_at_stop` | `true` if `on_leave` is `cancel_unvested` |

Vested shares are never taken (section 9). The founder keeps holding and voting with what
remains.

### 8.4 Renewal

A renewal proposal can enter the register from `renewal_window_blocks` before the term ends.
When it passes:

- If the seat lapsed exactly at the end of its term (a **late renewal**), it is reinstated: status
  `seated`, its seat span reopened, and every lot stopped at that boundary for `lapsed` resumes
  (stop cleared, nothing cancelled).
- The new term starts at the old term's end and lasts `term_blocks`; the term number becomes the
  action's `term`.
- Lapses are then processed again up to `e`.

So a late renewal treats the seat as never having ended. A renewal that does not pass before the
term ends leaves the seat lapsed.

### 8.5 Removal

Removal without cause stops vesting with acceleration; removal for cause stops it without. In
both, `cancel_at_stop` follows `on_leave`. Removal needs its own decision rule; the founder being
removed votes like any other holder (unless the rule has founder consent; see the lint
`removal_needs_consent`).

### 8.6 Key changes

A `rekey` records that `from` moved to `to`. Removal and renewal actions name a founder by
address; the fold follows that address through every recorded move to find the seat, when the
proposal is checked, when it is resolved, and when it is enacted. So a founder cannot escape a
removal vote by moving to a new key. `seats.json` has both cases.

## 9. Vesting

All arithmetic is on integers; products are computed with BigInt so nothing rounds before the
final floor division.

**Time-based vesting** of `T` shares under a schedule at effective height `e`:

1. `T <= 0`: 0.
2. `e < start + cliff_blocks`: 0.
3. `duration_blocks = 0`: `T` if `e >= start`, else 0.
4. `counted = floor((e - start) / period_blocks) × period_blocks`.
5. `counted >= duration_blocks`: `T`.
6. Otherwise `floor(T × counted / duration_blocks)`.

**A lot at height `h`** (`vestedAt`):

1. No schedule: every share is vested.
2. `T` = the lot's shares minus the milestones' shares.
3. The lot is **stopped** if `stop` is set, `stop <= h` and `cancel_at_stop`. Then `e = stop`,
   else `e = h`.
4. Each milestone is **in time** if it was resolved at a height `<= e` and not after its deadline:
   its shares vest. Otherwise, if it has a deadline and `h` is past it, its shares are
   **forfeited**.
5. Time vesting is computed at `e`. If `stop` is set, `stop <= h` and `accelerate_bp > 0`:
   `atStop` = time vesting at `stop`; `extra = floor((T - atStop) × accelerate_bp / 10000)`; time
   vesting becomes `min(T, max(time vesting, atStop + extra))`.
6. `vested = min(shares - forfeited, time vesting + milestone vesting)`.
7. Stopped: `outstanding = vested`, `unvested = 0`, `cancelled = shares - vested`,
   `forfeited = 0`. Otherwise: `outstanding = shares - forfeited`,
   `unvested = outstanding - vested`, `cancelled = 0`.

Cancelled and forfeited shares stop counting as outstanding, so they free room under the class's
`authorized`.

`nextVestingHeight` gives the next height at which more time-based shares vest, or none: the
cliff if `h` is before it, otherwise the next step, never past `start + duration_blocks`.
`vesting.json` pins both functions over 13 lots.

## 10. Voting

### 10.1 The snapshot

When a proposal takes effect at `e`, the fold records each address's **weight** at `e`: over the
lots they hold, outstanding shares (or, when `unvested_votes` is false, vested shares) times the
class's votes per share at `e`. A class's votes per share switch to `then_votes_per_share` from
the formation's declared height plus `sunset.after_blocks`. Only addresses with weight above 0
are recorded. `total` is the sum of weights. The seated founders at `e` are recorded too. Later
issues, transfers and amendments do not change an open vote.

### 10.2 Ballots

For each proposal, every ballot naming it is considered:

- A ballot not signed by its `voter` does not count ("not signed by the voter").
- A ballot from a voter with no weight in the snapshot does not count ("no votes at the
  snapshot"), except from a snapshot founder when the rule is `{ "by": "founders" }`.
- Each voter's **counting ballot** is the one with the earliest time; a tie goes to the lower
  record id. A voter cannot change their vote by signing again later.

### 10.3 The close

The proposal's **effective close** is `max(closes, e + min_period_blocks)`, with the charter in
force at `e`. Every vote stays open a full minimum period from the block it took effect,
whatever height the proposal claims. A counting ballot **counts** when its time is at or before
the effective close. Otherwise it is noted "waiting for its Bitcoin anchor" or "anchored after
the vote closed".

After the walk, each proposal's `tally` is the count (section 11, basis `deadline`) of the
ballots that count, and a proposal that is not resolved shows `closed` once `at` is past its
effective close.

## 11. Counting

`count(rule, weights, total, founders, ballots, basis)` sums the weights of yes, no and abstain
ballots. "All founders yes" means there is at least one snapshot founder and every one of them
cast a counting yes. All comparisons are exact integer arithmetic.

| Rule | Basis | Passes when |
|---|---|---|
| `{ "by": "founders" }` | any | All founders yes. |
| vote | `deadline` | `yes > 0`, and `yes × 10000 > threshold_bp × (yes + no)`, and `(yes + no + abstain) × 10000 >= quorum_bp × total`, and (if `founder_consent`) all founders yes. |
| vote | `consent` | `yes > 0`, and `yes × 10000 > threshold_bp × total`, and `yes × 10000 >= quorum_bp × total`, and (if `founder_consent`) all founders yes. |

Abstentions count toward the quorum, not the threshold. A consent count measures yes votes
against every vote in the snapshot, so it passes only when the outcome cannot change however the
rest vote. `count.json` has 20 cases at the boundaries.

## 12. Resolutions in practice

A **deadline** resolution is written after the close. It lists every ballot that counts, no more
and no fewer, so anyone can recount it. A **consent** resolution may be written as soon as the
yes votes already carry the vote against the whole snapshot; it lists the yes ballots it relies
on (and may list others).

Either way the resolution is a register entry: it needs one signature from anyone, and it takes
effect like any entry. Its tally is checked, never trusted.

## 13. Updates

An update counts when one of its signers held a seated seat at the update's **time**: its anchor
height, or, in a provisional fold before it has an anchor, the height it declares. The fold
tracks **seat spans**: when each address held a seated seat, ends inclusive. A span opens at
formation or appointment, closes when the seat ends, moves to the new address at a rekey, and is
reopened by a late renewal.

The author is the signer with the earliest qualifying time. An update with a dated signature but
no qualifying signer is listed under `issues`: "not signed by a founder seated at the time". An
update kept by the fold is shown only once its time is at or before `at`. Updates are listed by
declared height, newest first, then by id.

## 14. The state and its root

The fold returns the venture's state at `at`: lots with their vesting now, holders, classes,
seats, proposals with ballots and tallies, updates, register entries and issues. Ordering:

| List | Order |
|---|---|
| lots | id |
| holders | votes descending, then outstanding descending, then address. Holders with nothing outstanding are left out. `votes_bp` = `floor(votes × 10000 / total votes)`. |
| seats | term start, then address |
| proposals | opened, then id |
| ballots | voter, then id |

The **summary** (`summarize`) is:

```json
{
  "cohold_state": 1,
  "venture": "<id>", "at": 0, "provisional": false, "head": "<id>", "charter_version": 1,
  "classes": [{ "id": "", "outstanding": 0, "authorized": 0, "votes_per_share": 0 }],
  "holders": [{ "address": "", "by_class": { "<class>": { "outstanding": 0, "vested": 0, "unvested": 0 } },
                "outstanding": 0, "vested": 0, "votes": 0 }],
  "seats": [{ "address": "", "status": "", "term": 0, "term_end": 0, "ended_at": null }],
  "proposals": [{ "id": "", "status": "", "tally": { "yes": 0, "no": 0, "abstain": 0, "total": 0, "passed": false },
                  "passed": null, "enacted": false, "resolution": null }],
  "register": [{ "id": "", "type": "", "effective": 0 }]
}
```

`votes_per_share` is the value at `at`, after any sunset. `register` lists applied entries only,
in order. The **state root** is the lowercase hex SHA-256 of the summary's canonical JSON, with
no trailing newline. Rejected records, issues and updates are not in the root.

A verifier SHOULD show both folds at the tip: confirmed (what Bitcoin has dated) and
provisional (what is signed). `venture.json` has both at one height.

## Open issues

Each item below was reproduced against the code. Fixing any of them changes outcomes or roots,
so it is a protocol change, and the vectors pin today's behaviour until then.

1. **Fork choice depends on input order.** Each candidate on a head lapses terms up to its own
   height before the choice is made, and that shared state feeds the next candidate's
   requirement. Swapping two candidates can turn an applied `issue` into "no qualifying
   signature", with a different root.
2. **An unsigned entry can change the outcome.** A record with no valid signature but a high
   declared height (at or below `at`) still lapses seats before it is refused, so a valid
   `resign` behind it is refused with "that address holds no seat". `verifyBundle` passes
   unsigned records to the fold, so whoever publishes or relays a bundle can do this.
3. **One record, two entries.** A candidate refused at validation is also listed `later` (when
   nothing is chosen) or `orphaned` (when another entry is), with a second issue.
4. **A past fold counts future ballots.** A proposal's running tally at `at` counts ballots
   anchored after `at`, as long as they are at or before the close. The code's comment says
   "ballots anchored so far".
5. **Records revealed late rewrite history.** A ballot or register entry can be anchored in
   private and published later. A withheld on-time ballot makes a deadline resolution's list
   incomplete after the fact, which refuses it and everything after it; a withheld earlier ballot
   changes which of a voter's ballots counts; a withheld entry that completed earlier displaces
   the entry that took its place. To be written up as a decision.
6. **Some actions are not re-checked when resolved.** Only `issue`, `amend`, `remove_founder` and
   (seat exists) `renew_founder` are. Two renewals for term 2 both apply, giving term 2 three
   terms long; a second appointment overwrites a seat; a second `milestone` vote resolved after
   the deadline overwrites an in-time one and forfeits the shares.
7. **A late renewal can exceed `authorized`.** Resuming lots cancelled at the lapse does not
   check the class's cap. Once those shares have been reissued, a class can end up with
   12,000,000 outstanding against 10,000,000 authorized.
8. **Founder consent can be impossible.** A seated founder with no votes in the snapshot has
   their ballot dropped ("no votes at the snapshot"), so a `founder_consent` rule can never pass.
   Only `{ "by": "founders" }` rules make that exception.
9. **A threshold of 10,000 can never pass.** "More than all" is never true, even unanimously.
   The parser accepts it and the charter text reads "more than all of the votes cast".
10. **Key changes do not reach open votes.** A proposal's snapshot keeps the old address: after a
    rekey the old key's ballot counts and the new key's is dropped ("no votes at the snapshot").
    A rekey to an address whose seat has ended also overwrites that seat's record.
11. **Following key changes can cycle.** If a key moves away and back (B to C to B), the lookup
    loops until its 1,000-step cap and answers by parity: a removal naming B works, one naming C
    is refused with "that address holds no seat".
12. **No seated founders, no registrar.** With a founders registrar and every seat ended, no
    `issue` or `rekey` can complete until a vote appoints a founder.
13. **Backdated updates count while unanchored.** In a provisional fold an unanchored update is
    dated by the height it declares, so a founder who has left can claim a height from their
    term and be shown as an author until the anchor arrives.
14. **`provisional` on confirmed entries.** An applied entry is flagged provisional in a confirmed
    fold when any signature on it is unanchored, even one it did not need.
15. **Duplicates.** A repeated formation record makes the fold fail outright, so a publisher can
    make a bundle unfoldable. Repeated records with the same id are not merged: only the first
    copy's signatures count.
16. **`verifyBundle` can throw.** A body with a lone surrogate in a text field parses, then
    canonical JSON throws instead of the bundle reporting a problem.
17. **Canonical JSON edge cases.** A lone surrogate is refused in a string value but accepted in
    an object key. A sparse array encodes as `[1,,3]`, which is not JSON.
18. **Signature checks are loose in two places.** `content.length` is not compared with the real
    byte length. A stamp from a testnet address verifies, and can meet the "anyone" requirement
    of a resolution.
19. **Charter text claims more than the fold enforces.** Every sentence except clauses is marked
    `machine: true`, including protections, treasury, transfers, exits and liquidation rank,
    which no record lets the fold check. "Votes cast" excludes abstentions from the threshold,
    which readers may not expect.
20. **One path, two sentences.** `decisions.dissolve` renders in "Who decides what" and in
    "Exits". A redline pairs sentences by path, so a change to the dissolve rule shows once, in
    "Exits".
21. **The proof-of-work floor is low, and headers are checked alone.** A forged header needs
    difficulty 10^13, about a tenth of a current block's work, not the "several real blocks"
    the code comment says. Nothing ties a header to its neighbours or to the best chain.
22. **Small things.** Two checks in the parser cannot be reached: lowercase bech32 (the decoder
    already refuses other cases) and "a schedule of zero length has no cliff" (the cliff check
    before it already refuses). Two messages read "a amend proposal" and
    "a issue action".
