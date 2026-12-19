# The Cohold register: signatures, time and the fold

Status: protocol version 1. The reference implementation is `protocol/src/fold.ts`, with
`vesting.ts`, `needs.ts` and `root.ts`. Where this text and the code disagree, the code is the
reference; known gaps are listed under "Open issues" at the end. Record formats are in
[RECORDS.md](RECORDS.md), charter fields in [CHARTER.md](CHARTER.md). Vectors:
`protocol/vectors/refusals.json`, `seats.json`, `rules.json`, `vesting.json`, `count.json`,
`venture.json` and `witness.json`.

MUST and MUST NOT mark rules the reference code enforces.

## 1. In one page

- A venture's state is a **fold**: a pure function of the verified records and a block height
  `at`. Same records, same `at`, same options: same state, on any machine, whatever order the
  records arrive in.
- Cohold's clock is Bitcoin. A signature counts from the first block that anchors it
  ([RECORDS.md](RECORDS.md) section 9). A record is **complete** when every signature it needs is
  in. Its completion height is the anchor of the last signature it needed.
- If the charter names a **publication witness**, a signature counts from the later of its anchor
  and the first witness checkpoint that lists it, so a record kept private and shown later counts
  only from then. A witness silent for longer than its grace stops counting (section 15).
- Register entries form a chain through `prev`. Each entry takes effect at its **effective
  height**: the later of its completion and the previous entry's effective height (and never
  before its own declared height).
- If two entries name the same `prev`, the one that completed first wins; a tie goes to the
  lower record id. The loser is **orphaned**. Each candidate is judged on its own; only the
  chosen one changes the state.
- Ballots and updates sit outside the chain. A ballot counts if its signature is anchored at or
  before the vote's close. Votes are weighed by a snapshot taken when the proposal took effect,
  and follow each holder to a new key.
- A **confirmed** fold counts only anchored signatures. A **provisional** fold also counts
  signatures still waiting for an anchor, dated by the height their record declares, so people
  can see what is about to happen. Folding further ahead only runs the clocks (vesting, term
  ends, vote closes); it never moves when a record took effect.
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
| `provisional` | `false`: unanchored signatures do not count. `true`: they count, dated by the height their record declares. |

Inside the fold, a signature's **time** is its anchor height. An unanchored signature's time is
infinity in a confirmed fold; in a provisional one it is the `height` its record declares (a
ballot declares none: see section 10.2). A missing signature's time is infinity. `at` never
enters a time, so a provisional fold at a later height agrees with one at the tip on every
effective height.

**Merging.** Copies of one record (the same id, so the same body) are merged into one before
anything else: the union of their signatures, with each address's earliest anchor (an anchored
copy beats an unanchored one). Records are then taken in id order, and every list of signers is
in address order, so the input order changes nothing. A record whose `venture` is not this
venture's id is set aside with the issue "belongs to another venture". Ballots are grouped by
proposal, updates collected, and register entries grouped by `prev`.

**The witness.** Right after merging, checkpoint records are taken out and every other
signature's anchor is adjusted as section 15 says. Everything after that, the formation included,
reads the adjusted height as the signature's anchor. With no witness, nothing changes.

After merging, the input MUST contain exactly one formation record, or the fold fails with
"expected exactly one formation record, found N". Repeating the formation is harmless; two
different formations are an error.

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
| `checkpoint` | Not checked by requirement: only the charter's witness's signature matters (section 15). | |

**The registrar group** (`registrarGroupFor`). For `{ "by": "keys" }`: `k` = `threshold` of the
named addresses. For `{ "by": "founders" }`: of the currently seated founders, with
`n = max(1, seated count)`, `k` is `floor(n / 2) + 1` when `threshold` is `"majority"`, otherwise
`min(threshold, n)` (`registrarK`). With no seated founders the group is empty and cannot be met
(see section 8.7).

For a `rekey` whose `from` is a seated founder, the group is the **other** seated founders, with
`k = registrarK(threshold, seated count - 1)`: nobody's own key vouches for their own key change.
A lone seated founder is the exception: with nobody else seated, the group is that founder and
`k` is 1, so they still sign for themself. A rekey of an address that holds only lots uses the
ordinary group.

A `milestone` record for a milestone that is not in the named lot is refused with "no such lot
or milestone"; one for a milestone resolved by vote with "this milestone is resolved by a vote,
not a signature".

`needsFor(state, body)` in `needs.ts` computes the same requirement for an app that wants to
ask the right people, with labels such as "the registrar (a majority of the seated founders)",
"the registrar (2 of the other seated founders)" for a founder's rekey, or "an owner or
founder". It also covers ballots (the voter), updates (any one seated founder) and checkpoints
(the charter's witness alone; it throws "this venture names no witness" when there is none).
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
it". An applied entry is **provisional** when a signature that completed it is unanchored: an
`all` address's, or one of the `k` signatures that met a group (each group's signers sorted by
time, an anchored signature before an unanchored one at the same time). Extra signatures it did
not need never make it provisional.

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

Each candidate is judged against its own **view**: the state with the terms that end by a given
height lapsed (section 8.2), computed on a copy. Nothing a candidate's view lapses touches the
state unless that candidate is chosen, so the choice is a function of the records alone, and an
entry that is never chosen has no effect at all.

1. Take every register entry with `prev` = `head`, in id order. If there are none, stop.
2. For each candidate:
   1. Its `height` MUST NOT be below the head's declared height ("its height is lower than the
      entry before it").
   2. Its **base** is `max(head effective height, its height)`.
   3. Compute its requirement against the view at `min(base, at)`, and its completion
      (section 4). Not complete: refuse with "not yet signed by A, B" when an `all` address is
      missing, else "no qualifying signature". Anchored below its own height: refuse
      (section 4).
3. Sort the complete candidates by completion, then by record id (ascending, as strings).
4. Take them in that order. For each, its **effective height** is `max(completion, base)`. Skip it
   if that is infinite or after `at`. Otherwise validate it (section 6) against the view at its
   effective height. The first that passes is **chosen**. One that fails is refused with the
   reason.
5. If none is chosen, each complete candidate not refused gets an entry: `pending` ("waiting for
   a Bitcoin anchor") if its effective height is infinite, else `later`. Stop.
6. The chosen entry's view becomes the state: the terms ending by its effective height lapse.
   Enact it (section 7) and record it as `applied`. Every other complete candidate not refused is
   `orphaned`: "another entry took this place in the register first".
7. The chosen entry becomes `head`, with its effective and declared heights. Repeat.

A record appears in `entries` exactly once: refused, orphaned, later, pending or applied. After
the walk, lapse every term that ends at or before `at`.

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
  with `spend` ("a X action cannot be decided as Y", with "an" before a vowel: "an issue
  action cannot be decided as general").
- The decisions `amend`, `issue`, `founder_remove`, `founder_remove_cause`, `founder_appoint`,
  `founder_renew` and `milestone` MUST carry an action ("a X proposal needs an action", again
  "an amend proposal needs an action").
  `general`, `spend`, `sale` and `dissolve` may carry none.
- `closes` MUST be at least `height + voting.min_period_blocks` ("the vote must stay open at
  least N blocks").
- `e` MUST be before `closes` ("the proposal took effect after its own vote closed").
- `amend`: the new charter's `witness` MUST equal the current one, as canonical JSON ("the
  witness is fixed for the venture's life and cannot be amended"); its version MUST be the
  current version plus 1 ("the amended charter must be version N"); a class with shares outstanding MUST NOT be removed ("class "c" still has
  shares outstanding, so it cannot be removed"); no class may authorize fewer shares than it has
  outstanding ("class "c" would authorize fewer shares than are outstanding").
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
  ("this milestone is resolved by its counterparty's signature"), not be resolved yet ("that
  milestone is already resolved"), and `e` MUST NOT be after its deadline ("the milestone's
  deadline has passed").
- `spend`: no checks.

### 6.4 resolution

- The proposal MUST be in the register before this entry ("no such proposal in the register
  before this entry") and not resolved ("that proposal is already resolved").
- `deadline`: `e` MUST be after the proposal's effective close (section 10.3): "a deadline
  resolution must come after the vote closes". `ballots` MUST be exactly the ballots that count
  (section 10): "it leaves out N valid ballot(s), e.g. ID" or "it counts N ballot(s) that do not
  count, e.g. ID".
- `consent`: each listed ballot MUST be the counting ballot of the holder (or holders) it speaks
  for ("ballot ID is not its voter's counting ballot"), MUST be anchored at or before the
  effective close ("ballot ID was anchored after the vote closed"), and MUST be anchored at or
  before `e` ("ballot ID was anchored after this resolution"): a resolution can only rely on
  ballots that existed when it took effect. The list may leave ballots out. The recount MUST
  pass ("a consent resolution is only valid once the yes votes carry it").
- The recount (section 11) of the listed ballots, with this basis, MUST equal `tally` in every
  field, `passed` included: "its tally does not match the ballots (recounted: ...)".
- If it passed and the proposal has an action, every check on that action in section 6.3 runs
  again against the state at `e`, and MUST still pass. The differences from the first check:
  an `amend` that is no longer the next version is "the charter changed since the proposal; this
  amendment is stale"; a `remove_founder` or `renew_founder` whose founder has no seat now is
  "that founder no longer holds a seat"; the renewal window is not checked again; and a late
  renewal (section 8.4) must fit the class caps. So a second renewal of the same term is refused
  ("the next term is term N"), a second appointment never overwrites a seat ("that address
  already holds a seat"), and a second milestone vote cannot overwrite the first ("that milestone
  is already resolved").

A resolution that records a failed vote is valid: the tally says `passed: false` and nothing is
enacted.

### 6.5 milestone, rekey, resign

- `milestone`: not already resolved ("that milestone is already resolved"); `e` MUST NOT be after
  the milestone's deadline ("the milestone's deadline has passed").
- `rekey`: `from` MUST hold a lot or a seat ("the old address holds nothing here"); `to` MUST NOT
  hold a seated seat ("the new address already holds a seat") nor any seat that has ended ("the
  new address held a seat before"), so a seat's record is never overwritten.
- `resign`: `address` MUST hold a seated seat ("that address holds no seat").

## 7. Enactment

| Entry | Effect at `e` |
|---|---|
| `issue` | One lot per issuance, id `<record id>:<index>`, `issued_at` = `e`. With a resolution as authority, that proposal is marked issued. |
| `proposal` | Opens a vote: snapshot weights at `e` (section 10.1), the seated founders, `opened` = `e`, the effective close, and the decision's rule from the current charter. |
| `resolution` | Marks the proposal resolved with this resolution, `passed` from the tally. If it passed and has an action, enacts the action (below) and marks it `enacted`. |
| `milestone` | Records the milestone as resolved at `e`. |
| `rekey` | Appends the move to the venture's key changes, in register order. Every lot held by `from` moves to `to`. A seat at `from` moves to `to` with its term and history; if seated, its seat span closes at `from` and opens at `to` (section 13). |
| `resign` | Ends the seat as `resigned` (section 8.3). |

**Actions**

| Action | Effect |
|---|---|
| `amend` | The new charter replaces the old, from `e`. Running terms keep their end. |
| `issue` | Nothing yet: a separate `issue` record with this resolution as authority creates the lots. |
| `remove_founder` | Ends the seat (followed through key changes) as `removed`; with decision `founder_remove_cause`, the lots' stop reason is `removed_for_cause` and there is no acceleration. |
| `appoint_founder` | A new seat at the address: term 1 from `e`, ending `term_blocks` later. If the address held a seat that has ended, that seat is seated again instead: the next term number, from `e`, with the new name and role, and its history kept ("seated again"). |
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
  (stop cleared, nothing cancelled). The shares the lapse cancelled count as outstanding again,
  so the resolution is refused unless every class they belong to still has room under its
  `authorized`: "restoring the founder's cancelled shares, class "c" would have N shares
  outstanding, more than the M authorized".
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

A `rekey` records that `from` moved to `to`. The venture keeps its key changes as a list in
register order. Removal and renewal actions name a founder by address; the fold finds the seat
when the proposal is checked, when it is resolved, and when it is enacted:

1. If the address holds a seat (of any status), that is the seat.
2. Otherwise start at the address and take the key changes once, in register order: whenever a
   change's `from` is the current address, move to its `to`. The seat is at the address reached.

One pass, so a key that moves away and back (B to C to B) resolves to the seat's real address
and nothing can loop. A founder cannot escape a removal vote by moving to a new key, and any key
they have held names them. `seats.json` and `rules.json` have the cases.

### 8.7 No seated founders

With a founders registrar and every seat ended, no `issue` or `rekey` can complete: the registrar
group is empty. The recovery path is a vote, and a vote needs no registrar: any holder with
votes can propose `founder_appoint`, ballots are signed by their voters, and a resolution needs
one signature from anyone (section 3). When the resolution is enacted the appointed founder is
seated and is the registrar again. This works when `decisions.founder_appoint` is decided by
`{ "by": "vote" }` without `founder_consent`, as in the default charter. A `{ "by": "founders" }`
rule, or a vote with `founder_consent`, can never pass with nobody seated, so such a charter would
first need an `amend` by a vote without consent to change it.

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

Votes belong to **holders**: the addresses in the snapshot. A holder is **eligible** when they
have weight above 0, or when they are a snapshot founder and the rule asks for founders: the
rule is `{ "by": "founders" }` or has `founder_consent`. So a seated founder with no shares can
still give or withhold consent; their ballot carries weight 0.

A ballot's **time** is its voter's anchor height, if that is at or before `at`. A signature
anchored after `at` is treated as not anchored yet: a fold at a past height does not see it.
Before an anchor, a ballot's time is infinity in a confirmed fold and, in a provisional one, the
proposal's effective height (a ballot declares no height; this is the earliest it could have
been cast).

Votes follow holders across key changes. For a holder `h` and a time `t`, the **key at `t`** is
found by taking the key changes enacted after the proposal's snapshot, in register order, and
moving from `from` to `to` whenever `from` is the current key and the change's effective height
is at or before `t`. For each proposal, every ballot naming it is considered:

- A ballot not signed by its `voter` does not count ("not signed by the voter").
- The ballot **speaks for** every eligible holder whose key at the ballot's time is the ballot's
  `voter`. Its weight is the sum of their snapshot weights.
- A ballot that speaks for nobody does not count: "this key had moved to a new key when the
  ballot was anchored" when its voter is a snapshot holder whose key had moved by then, else
  "no votes at the snapshot".
- Each holder's **counting ballot** is, among the ballots that speak for them, an anchored one
  before an unanchored one, then the earliest time, then the lower record id. A holder cannot
  change their vote by signing again later. A ballot that is not the counting ballot for anyone
  it speaks for is noted "this voter's earlier ballot counts", or, when both are anchored in the
  same block, "anchored in the same block as this voter's other ballot, which counts (the lower
  record id wins)".

So after a rekey the new key casts the snapshot weight the old key held, and a ballot from the
old key anchored after the rekey took effect does not count. A ballot the old key cast before the
rekey is still the holder's ballot. The server-side check for a new ballot must apply the same
rule; the simplest exact match is to fold with the ballot added and refuse it when it speaks for
nobody.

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
ballots, each counted once per holder it speaks for, under that holder's snapshot address. "All
founders yes" means there is at least one snapshot founder and every one of them cast a counting
yes, whatever their weight. All comparisons are exact integer arithmetic.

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
on (and may list others), each anchored by the block the resolution takes effect.

Either way the resolution is a register entry: it needs one signature from anyone, and it takes
effect like any entry. Its tally is checked, never trusted.

## 13. Updates

An update counts when one of its signers held a seated seat at the update's **time**: its anchor
height (if at or before `at`), or, in a provisional fold before it has an anchor, the height it
declares. The fold tracks **seat spans**: when each address held a seated seat, ends inclusive,
and how the span ended: the term ran out, an entry (resignation, removal) ended the seat, or a
rekey moved the seat to a new address, which the span records. A span opens at formation or
appointment, closes when the seat ends, moves to the new address at a rekey, and is reopened by
a late renewal.

An unanchored signature can only date an update into a span whose seat is still held: the span is
open, or ended because its term ran out, or moved to a new address whose own span is still held,
followed across any number of rekeys. A founder who resigned or was removed cannot backdate an
update into the seat they gave up, even through an older key; a founder who posts and then moves
to a new key keeps the update. Once the update is anchored, its anchor decides.
A lapse is only a clock, so this rule gives the same answer at the tip and projected past the end
of the term.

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
no trailing newline. Rejected records, issues, updates, checkpoints and the witness state are
not in the root; the effective heights in it already reflect the witness.

A verifier SHOULD show both folds at the tip: confirmed (what Bitcoin has dated) and
provisional (what is signed). `venture.json` has both at one height.

## 15. The publication witness

`witnessing()` in `fold.ts`; the reasons are in `docs/DECISIONS.md` D16. Vectors: `witness.json`.

An anchor proves a signature existed by some block, not that anyone else could see it then. The
charter's `witness` ([CHARTER.md](CHARTER.md) section 2.3) names one key that publishes the
venture's records and lists each signature it publishes in a signed **checkpoint**
([RECORDS.md](RECORDS.md) section 6.4). A signature then counts from the later of its own anchor
and the first checkpoint that lists it. This step runs right after merging (section 2), before
anything else, with the formation's charter: no amendment can change the witness (section 6.3).

### 15.1 No witness

When the charter's `witness` is `null`, every checkpoint is set aside with the issue "this venture
names no witness", every other signature keeps its anchor, and the state's `witness` is `null`.
The rest of this spec applies unchanged.

### 15.2 Which checkpoints can count

Each checkpoint is checked in turn, and the first rule it breaks sets it aside as an issue:

1. Its `venture` MUST be this venture's id: "belongs to another venture".
2. It MUST carry the witness's signature: "not signed by the venture's witness". Other signatures
   on it count for nothing.

A checkpoint's **own time** is its witness signature's anchor, when that is at or before `at`. In a
provisional fold, an unanchored checkpoint's own time is the `height` it declares. Otherwise it is
infinity. The declared height dates nothing once there is an anchor: a checkpoint anchored below
the height it declares still counts from its anchor.

A checkpoint names its predecessor by id, so a later checkpoint's anchor also proves every earlier
one on its chain existed by then. A checkpoint's **time** is therefore the earliest own time among
itself and all checkpoints descended from it through `prev`. A proof that never completes only
delays its listings until a later checkpoint is anchored.

### 15.3 The chain

The witness keeps one chain of checkpoints per venture, each naming the one before in `prev`. The
fold walks it:

1. Start with `prev` = `null`, `last` = the formation's declared height, and nothing listed.
2. Take the checkpoints that passed section 15.2 and name this `prev`, sorted by time, then by
   record id. If there are none, or the first one's time is after `at`, stop.
3. The first is the next link. Its **counted time** is `t = max(its time, last)`.
4. If `t - last` is more than `grace_blocks`, the witness was silent too long:
   `silent_from = last + grace_blocks`. Stop. This checkpoint and every one after it never count.
5. Every other checkpoint naming the same `prev` is an issue: "the witness signed another
   checkpoint after the same one, which proves it equivocated; the earliest counts". The walk
   never follows them.
6. Each entry in the link's `seen` that is not listed yet is **listed** at `t`.
7. Set `last = t`; the link is the new `prev`. Repeat.

After the walk, a confirmed fold that found no silence checks the time since the last link: if
`at - last` is more than `grace_blocks`, `silent_from = last + grace_blocks`. A provisional fold
skips this check.

So a gap longer than the grace between two links, or between the formation and the first link,
is a fact of the records and ends the chain in every fold. The silence after the last link
depends on how far ahead a fold looks, so only a confirmed fold judges it: a provisional fold that
looks years ahead does not declare the witness silent. A checkpoint that hangs from one that does
not count (a losing branch, after the silence, or missing from the records) never counts either.

### 15.4 When a signature counts

For each signature on every other record, by address `a` on record `r`, with anchor `h`
(section 2), the first row that applies:

| Case | The anchor the rest of the fold sees |
|---|---|
| `h` is `null` | `null`: still waiting for an anchor. |
| `<r>:<a>` is listed at `t` | `max(h, t)` |
| Not listed, and the witness is silent | `max(h, silent_from)` |
| Not listed, and `h` is after `at` | `h`, which does not count at `at` anyway. |
| Not listed, and `h` is at or before `at` | `null`, as if not anchored yet. Counted in `waiting`. |

A listing covers one signature, not a record: a co-signer who keeps their own signature back
gets no early time from the others' listing.

So an anchored signature the witness has not listed yet waits. In a confirmed fold it does not
count; in a provisional one it counts at its record's declared height (a ballot at its proposal's
effective height, section 10.2), and an entry it completes is provisional. The formation is no
exception: a venture is not formed in a confirmed fold until the witness lists the formation's
signatures, or its grace from the formation's declared height runs out.

Once the witness is silent, every signature it never listed counts from its anchor again, but
never from before `silent_from`. From there on the venture runs on anchors alone, as with no
witness, and a record kept private across the silence counts from `silent_from` at the earliest.

Checkpoints never enter the register: they are not entries and not in the state root.

### 15.5 The witness in the state

With a witness, `VentureState.witness` is:

| Field | Meaning |
|---|---|
| `address`, `grace_blocks` | From the charter. |
| `checkpoints` | How many links on the chain count at `at`. |
| `last` | The counted time of the last of them, or `null` before the first. |
| `silent_from` | Where the witness stopped counting, or `null`. |
| `waiting` | Signatures anchored at or before `at` that the witness has not listed. Each counts once it is listed. |
| `unpublished` | Entries the counted links list that match no signature on the records folded. |

`unpublished` checks the witness's part of the bargain: it must publish what it lists. A witness
that lists a signature while the record stays hidden lets it count from that early listing once
shown, without signing a second chain. While the record stays hidden, every fold of the published
records shows `unpublished` above 0. An honest witness's own bundle shows 0; above 0 can also mean
the copy of the records being folded is incomplete. A verifier SHOULD warn whenever it is above 0.
The command-line verifier, `/verify` and the venture page do.

The witness state is not in the state root (section 14).

## Open issues

Each item below was reproduced against the code and is left open on purpose. The issues found
while writing this spec and fixed since have their rules in the sections above, with a
regression test each in `protocol/test/regressions.test.ts`.

1. **Records revealed late, where no witness answers for them.** With a witness (section 15), a
   ballot or register entry kept private counts only from when the witness lists it, so it cannot
   reopen a resolved vote or take a slot already filled. What remains:
   - A charter with `witness: null` keeps the anchors-only rule, and the attack works there in
     full. A withheld on-time ballot makes a deadline resolution's list incomplete after the fact,
     which refuses it and everything after it; a withheld earlier ballot changes which of a
     voter's ballots counts; a withheld entry that completed earlier displaces the entry that took
     its place. Lint marks such a charter as a danger (`no_witness`).
   - A witness can refuse to list a record, which holds it back until the witness lists it or
     falls silent. Nothing proves the refusal: the signed receipts D16 plans are not built.
   - A witness that lists a signature while keeping the record hidden lets it count from that
     listing once shown. Until then every fold shows it in `unpublished` (section 15.5).
   - Two checkpoints after the same one prove the witness equivocated, but the fold still counts
     the earliest branch, so a branch signed and anchored early in private wins when shown.
   - After the witness falls silent, signatures count from their anchors again, from
     `silent_from` on, so a record kept private across the silence counts from there.
2. **No seated founders, no registrar.** With a founders registrar and every seat ended, no
   `issue` or `rekey` can complete until a vote appoints a founder. That vote needs no registrar;
   section 8.7 describes the recovery path and the one charter that cannot use it.
