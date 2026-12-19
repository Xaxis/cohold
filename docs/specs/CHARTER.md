# The Cohold charter

Status: protocol version 1. The reference implementation is `protocol/src/`: `types.ts` (shapes),
`parse.ts` (`parseCharter`), `defaults.ts`, `explain.ts` and `lint.ts`; the fold in `fold.ts`
enforces the machine rules. Where this text and the code disagree, the code is the reference;
known gaps are listed under "Open issues" in [REGISTER.md](REGISTER.md).

## 1. What the charter is

The charter is a venture's rules as data. Founders and first holders sign it inside the formation
record. It changes only when a proposal with an `amend` action passes, and each amendment carries
the whole new charter with the next version number. Every rule renders to one plain sentence
(section 5), and a linter flags dangerous or unusual choices (section 6).

Some rules are **machine rules**: the fold enforces them, so a record that breaks one is refused
or has no effect. Others are **declared rules**: they bind people, are shown in plain words and
are linted, but no record type in version 1 lets the fold check them. Section 3 says which is
which.

## 2. Fields

A charter is an object with exactly these fields. Integers, heights, blocks, basis points and
text limits are as defined in [RECORDS.md](RECORDS.md) section 2.

### 2.1 `version`

Integer, 1 to 1,000,000. The charter's own version. An amendment MUST carry exactly the current
version plus 1. A formation's charter may carry any version; the default is 1.

### 2.2 `registrar`

Who keeps the register of who owns what: only the registrar can record an `issue` or a `rekey`.
Governance records (proposals, ballots, resolutions) never need the registrar, so a registrar
cannot block a vote.

| Form | Fields | Rule |
|---|---|---|
| `{ "by": "founders", "threshold": n }` | `threshold`: an integer from 1 to 12, or `"majority"` | Any `n` seated founders; if fewer than `n` are seated, all of them. `"majority"`: more than half of the seated founders, `floor(seated / 2) + 1` (`registrarK`), recounted at each change. If no founder is seated, nobody can act as registrar. |
| `{ "by": "keys", "addresses": [...], "threshold": n }` | 1 to 15 distinct addresses; `threshold` 1 to the number of addresses | Any `n` of the named keys, for example a transfer agent's. |

### 2.3 `witness`

The publication witness: the key that publishes the venture's records and lists each signature it
publishes in a signed checkpoint. A signature counts from the later of its anchor and the first
checkpoint that lists it, so a record kept private and shown later counts only from then
([REGISTER.md](REGISTER.md) section 15). The field MUST be present, even as `null`.

| Form | Fields | Rule |
|---|---|---|
| `null` | none | No witness: a signature counts from its anchor alone. |
| `{ "address": Address, "grace_blocks": n }` | `grace_blocks`: 144 to 52,560 (`WITNESS_GRACE`: a day to a year) | The witness checkpoints at least every `grace_blocks`, even with nothing new. After a longer silence it stops counting: signatures it never listed count from their anchors, never from before the silence ran out, and its later checkpoints never count. |

The witness is fixed for the venture's life: an amendment whose charter has a different `witness`
is refused ("the witness is fixed for the venture's life and cannot be amended"). There is no way
to change or add a witness in this version.

### 2.4 `classes`

1 to 8 share classes, ids distinct.

| Field | Type | Meaning |
|---|---|---|
| `id` | `^[a-z][a-z0-9_]{0,23}$` | Referenced by issuances. |
| `name` | Text(1, 80) | |
| `authorized` | 0 to 10^12 | Most shares of this class that may ever be outstanding. |
| `votes_per_share` | 0 to 1,000 | 0: non-voting. |
| `sunset` | `null` or `{ "after_blocks": Blocks, "then_votes_per_share": 0 to 1,000 }` | From the formation's declared height plus `after_blocks`, each share carries `then_votes_per_share` votes instead. |
| `liquidation_rank` | 0 to 100 | Rank in a sale or dissolution; 0 is paid first; equal ranks share pro rata. Declared only. |

### 2.5 `founders`

| Field | Type | Meaning |
|---|---|---|
| `term_blocks` | 144 to 10,000,000 | Length of one founder term. A seat ends by itself when its term runs out. |
| `renewal_window_blocks` | Blocks, less than `term_blocks` | A renewal proposal's declared height MUST be no earlier than this many blocks before the term ends. |
| `on_leave` | `"cancel_unvested"` or `"keep_vesting"` | When a seat ends (lapse, removal, resignation), the founder's unvested shares are cancelled, or keep vesting on schedule. |
| `accelerate_on_removal_without_cause_bp` | bp | Share of the unvested time-based shares that vest at once when a founder is removed without cause. |
| `vested_shares_survive_removal` | MUST be `true` | Fixed. Losing a seat never takes vested shares; it is stated so nobody wonders. |

### 2.6 `decisions`

An object with exactly these 11 keys. Each value is a decision rule.

| Rule | Fields | Passes when |
|---|---|---|
| `{ "by": "founders" }` | none | Every founder seated when the proposal entered the register votes yes. |
| `{ "by": "vote", "threshold_bp", "quorum_bp", "founder_consent" }` | `threshold_bp` 1 to 9,999; `quorum_bp` 0 to 10,000; `founder_consent` boolean | Yes votes are more than the threshold, enough weight took part, and, with `founder_consent`, every seated founder voted yes (a founder with no votes still gives or withholds consent; with no founder seated at the snapshot, no vote with consent can pass). Exact rules in [REGISTER.md](REGISTER.md) sections 10 and 11. |

| Decision | Plain name | Action it carries |
|---|---|---|
| `general` | an ordinary resolution | none |
| `spend` | spending above the treasury limit | `spend`, or none |
| `issue` | issuing new shares | `issue` (required). Also gates `issue` records with `authority: "founders"`: allowed only when this rule is `{ "by": "founders" }`. |
| `amend` | changing this charter | `amend` (required) |
| `founder_renew` | renewing a founder's term | `renew_founder` (required) |
| `founder_remove` | removing a founder without cause | `remove_founder` (required) |
| `founder_remove_cause` | removing a founder for cause | `remove_founder` (required) |
| `founder_appoint` | appointing a new founder | `appoint_founder` (required) |
| `milestone` | agreeing a milestone was met | `milestone` (required) |
| `sale` | selling or merging the company | none |
| `dissolve` | dissolving the company | none |

A proposal's rule is fixed when the proposal enters the register: a later amendment does not
change how an open vote is counted.

### 2.7 `voting`

| Field | Type | Meaning |
|---|---|---|
| `min_period_blocks` | 1 to 10,000,000 | A proposal's `closes` MUST be at least its declared height plus this, and the vote stays open until at least the block it took effect plus this, whatever its `closes` says. |
| `unvested_votes` | boolean | `true`: every outstanding share votes. `false`: only vested shares vote. |

### 2.8 `protections` (declared)

| Field | Type | Meaning |
|---|---|---|
| `preemptive_rights` | boolean | Owners may buy their pro rata share of a new issue before outsiders. |
| `report_every_blocks` | Blocks | Founders post a signed `update` at least this often. 0: never required. |
| `conflict_disclosure` | boolean | Conflicts of interest are disclosed before a vote that touches them. |

### 2.9 `treasury` (declared)

| Field | Type | Meaning |
|---|---|---|
| `spend_vote_above_sats` | 0 to 2,100,000,000,000,000 | Spending more than this in one decision needs the `spend` rule. |
| `signers` | 0 to 15 distinct addresses | The treasury multisig's keys. Empty: no treasury yet. |
| `threshold` | 0 to 15 | 0 when there are no signers; otherwise 1 to the number of signers. |
| `report_every_blocks` | Blocks | A treasury report is due at least this often. 0: none required. |

### 2.10 `transfers` (declared)

| Field | Type | Meaning |
|---|---|---|
| `lockup_blocks` | Blocks | No share changes hands for this long after issue. |
| `rofr_blocks` | Blocks | The company's right of first refusal window. |
| `holders` | `"anyone"` or `"approved"` | Who may hold shares. |

### 2.11 `exits` (declared)

| Field | Type | Meaning |
|---|---|---|
| `drag_along_bp` | bp | Holders of more than this share of votes can require everyone to join a sale. 0: no drag-along. |
| `tag_along` | boolean | Minority holders may join a sale of a controlling stake on the same terms. |

### 2.12 `clauses`

0 to 50 of `{ "title": Text(1, 120), "text": Text(1, 4000) }`. Free text with no machine rule,
always shown as not machine-checked.

## 3. What the fold enforces

| Field | Enforced by the fold | How |
|---|---|---|
| `version` | yes | Amendments are version + 1, checked when proposed and again when enacted. |
| `registrar` | yes | Signatures required on `issue` and `rekey`. |
| `witness` | yes | When each signature counts; checkpoints from any other key have no effect. An amendment cannot change it. |
| `classes[].id`, `authorized` | yes | Every issuance names a class; outstanding never exceeds authorized at the time of an issue, nor when a late renewal restores a founder's cancelled shares. An amendment cannot drop a class with shares outstanding or authorize fewer than are outstanding. |
| `classes[].votes_per_share`, `sunset` | yes | Voting weights and snapshots. |
| `classes[].liquidation_rank` | no | Declared. |
| `founders.*` | yes | Terms, lapses, renewal windows, what happens to unvested shares, acceleration. |
| `decisions.*` | yes | Each proposal is counted by its decision's rule; actions need their matching decision. `sale` and `dissolve` pass or fail but enact nothing. |
| `voting.*` | yes | Minimum period, counted from the declared height and again from the effective height, and which shares vote. |
| `protections.*` | no | Declared. |
| `treasury.*` | no | Declared. The fold holds no money. A passed `spend` proposal is an authorization on the record; the fold does not compare its `sats` with `spend_vote_above_sats`. |
| `transfers.*` | no | Declared. Version 1 has no transfer record; `rekey` moves a holder's own shares to a new key. |
| `exits.*` | no | Declared. |
| `clauses` | no | Free text. |

Changing any charter field after formation needs an amendment, and `witness` cannot be changed at
all. Running terms keep the end they had; a new `term_blocks` applies to terms that start after
the amendment.

## 4. Defaults

`defaultCharter(witness?)` is where a new venture starts. It is protective by default: terms that
end, removal by owners, amendment harder than anything it could weaken, quarterly reports, no
super-voting. The app passes its host's witness address (the one `/api/witness` shows), so new
drafts there name it; on a host with no witness key set, they name none.

| Field | Default |
|---|---|
| `version` | 1 |
| `registrar` | `{ "by": "founders", "threshold": "majority" }`: with two founders, both sign; with three, any two |
| `witness` | Given a witness address: that address with a grace of 1,008 blocks (about a week, `WITNESS_GRACE_BLOCKS`). Otherwise `null`. |
| `classes` | one class: `common`, "Common", 100,000,000 authorized, 1 vote per share, no sunset, rank 0 |
| `founders.term_blocks` | 105,120 (about 2 years) |
| `founders.renewal_window_blocks` | 4,032 (about 4 weeks) |
| `founders.on_leave` | `cancel_unvested` |
| `founders.accelerate_on_removal_without_cause_bp` | 2,500 (25%) |
| `decisions.general`, `spend`, `founder_renew`, `founder_remove_cause`, `founder_appoint`, `milestone` | vote: threshold 5,000, quorum 3,334, no founder consent |
| `decisions.issue` | vote: threshold 5,000, quorum 5,000 |
| `decisions.amend` | vote: threshold 7,500, quorum 5,000 |
| `decisions.founder_remove` | vote: threshold 6,666, quorum 5,000 |
| `decisions.sale` | vote: threshold 6,666, quorum 5,000 |
| `decisions.dissolve` | vote: threshold 7,500, quorum 5,000 |
| `voting` | `min_period_blocks` 1,008 (about a week); `unvested_votes` true |
| `protections` | preemptive rights; a report every 13,140 blocks (a quarter); conflict disclosure |
| `treasury` | no signers, threshold 0, votes above 10,000,000 sats, a report every 13,140 blocks |
| `transfers` | lockup 52,560 blocks (a year), right of first refusal 2,016 blocks, approved holders only |
| `exits` | drag-along at 7,500 bp, tag-along on |
| `clauses` | none |

`defaultVesting(start)` is the usual founder schedule: start at `start`, a 52,560-block cliff,
210,240 blocks in all, 4,380-block (monthly) steps, no milestones.

The default charter with a witness lints clean: no findings at all. Without one it raises only
`no_witness`.

## 5. Plain language

`explain(charter)` turns the charter into a list of sentences. Each sentence is
`{ path, section, text, machine }`: `path` names the rule it comes from, so a redline can show
sentence-level changes and every sentence points at the field a verifier checks. No two
sentences share a path. `machine` is `false` for free-text clauses and for every sentence in the
sections the company keeps rather than the fold: owner protections, treasury, transfers and exits
(the liquidation rank included).

**Number words.** Whole numbers are written with thousands separators (`100,000,000`). Basis
points use `pct`: 5,000 is "half", 6,666 and 6,667 are "two thirds", 7,500 is "three quarters",
10,000 is "all"; anything else is a percentage with up to two decimals and trailing zeros dropped
(3,334 is "33.34%", 2,500 is "25%"). Block spans use `blocksToWords`: 0 is "no time"; an exact
number of years or months says so ("about 2 years", "about 6 months"); otherwise years to one
decimal, then rounded months, then exact weeks, then rounded days, then rounded hours (6 blocks
each), then minutes (10 per block).

**A decision rule** reads "every seated founder must agree" for `{ "by": "founders" }`. A vote
rule reads "more than {threshold} of the votes cast must be yes" (votes cast are yes and no;
abstentions count only toward the quorum), then ", at least {quorum} of all
votes must take part" when the quorum is above 0, then ", and every seated founder must vote yes"
with founder consent.

**The sentences, in order:**

| Section | Path | When | Says |
|---|---|---|---|
| The register | `registrar` | always | Who keeps the register and how many must sign: "a majority of the seated founders", "any one seated founder", "any {n} seated founders", or "{m} named keys, {n} of which". |
| The register | `witness` | always | With a witness: its key, that a signature counts from when it was both anchored and listed, the grace in words and blocks, and that the witness cannot be changed. Without one: that a signature counts from its anchor alone, so a record kept private can undo what others built on. |
| Share classes | `classes[i]` | each class | Name, authorized count, votes per share; the sunset if any. |
| Founders | `founders.term_blocks` | always | The term length. "It is not for life." |
| Founders | `founders.renewal_window_blocks` | always | The window and the `founder_renew` rule. |
| Founders | `decisions.founder_remove` | always | Removal without cause and its rule. |
| Founders | `decisions.founder_remove_cause` | always | Removal for cause and its rule. |
| Founders | `founders.vested_shares_survive_removal` | always | Vested shares survive losing a seat. |
| Founders | `founders.on_leave` | always | Cancelled, or keep vesting. |
| Founders | `founders.accelerate_on_removal_without_cause_bp` | above 0 | The acceleration. |
| Who decides what | `decisions.{k}` | always | For `general`, `issue`, `spend`, `amend`, `founder_appoint`, `milestone`, `sale`, `dissolve`, in that order. |
| How votes work | `voting.min_period_blocks` | always | The minimum period, and that a ballot counts when a block at or before the close anchors it. |
| How votes work | `voting.unvested_votes` | always | Which shares vote. |
| How votes work | `voting.snapshot` | always | Voting power is counted when a proposal enters the register. A fixed sentence with no field. |
| Owner protections | `protections.preemptive_rights` | always | |
| Owner protections | `protections.report_every_blocks` | always | |
| Owner protections | `protections.conflict_disclosure` | when true | |
| Treasury | `treasury.signers` | always | The multisig, or no treasury yet. |
| Treasury | `treasury.spend_vote_above_sats` | always | The limit and the `spend` rule. |
| Treasury | `treasury.report_every_blocks` | above 0 | |
| Transfers | `transfers.lockup_blocks` | always | |
| Transfers | `transfers.rofr_blocks` | above 0 | |
| Transfers | `transfers.holders` | always | |
| Exits | `exits.drag_along_bp` | always | |
| Exits | `exits.tag_along` | always | |
| Exits | `exits.dissolve` | always | The `dissolve` rule and the order of payment. |
| Exits | `classes[i].liquidation_rank` | each class, when there is more than one | "In a sale or dissolution, {name} shares are paid first" (rank 0) or "in rank {rank + 1}". |
| Who decides what | `decisions.amend.note` | always | Every change is a vote shown as a redline. A fixed sentence. |
| Other clauses | `clauses[i]` | each clause | "{title}: {text}", with `machine: false`. |

The default charter renders as follows, with no witness (`defaultCharter()`):

| Path | Text |
|---|---|
| `registrar` | The register of who owns what is kept by the founders: a majority of the seated founders must sign each change, and only a change these rules allow. |
| `witness` | There is no witness: a signature counts from its Bitcoin anchor alone, so a record signed and anchored in private can be shown later and undo what others built on, even a vote already resolved. |
| `classes[0]` | Common shares: up to 100,000,000 may exist, each with one vote. |
| `founders.term_blocks` | A founder's seat lasts one term of 105,120 blocks (about 2 years). It is not for life. |
| `founders.renewal_window_blocks` | A renewal vote can open 4,032 blocks (about 4 weeks) before a term ends. To renew, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. If no renewal passes, the seat ends with the term. |
| `decisions.founder_remove` | Owners can remove a founder without cause. For that, more than two thirds of the votes cast must be yes, at least half of all votes must take part. |
| `decisions.founder_remove_cause` | Owners can remove a founder for cause. For that, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `founders.vested_shares_survive_removal` | Losing a seat never takes away shares that have already vested. Control and ownership are separate. |
| `founders.on_leave` | When a founder's seat ends, their shares that have not vested yet are cancelled. |
| `founders.accelerate_on_removal_without_cause_bp` | A founder removed without cause vests 25% of their unvested shares at once. |
| `decisions.general` | For an ordinary resolution, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `decisions.issue` | For issuing new shares, more than half of the votes cast must be yes, at least half of all votes must take part. |
| `decisions.spend` | For spending above the treasury limit, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `decisions.amend` | For changing this charter, more than three quarters of the votes cast must be yes, at least half of all votes must take part. |
| `decisions.founder_appoint` | For appointing a new founder, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `decisions.milestone` | For agreeing a milestone was met, more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `decisions.sale` | For selling or merging the company, more than two thirds of the votes cast must be yes, at least half of all votes must take part. |
| `decisions.dissolve` | For dissolving the company, more than three quarters of the votes cast must be yes, at least half of all votes must take part. |
| `voting.min_period_blocks` | Every vote stays open at least 1,008 blocks (about 1 week). A ballot counts when a Bitcoin block at or before the closing height anchors it. |
| `voting.unvested_votes` | Shares vote from the day they are issued, vested or not. |
| `voting.snapshot` | Voting power is counted at the moment a proposal enters the register, so nobody can buy votes after seeing it. |
| `protections.preemptive_rights` | Before new shares go to anyone else, existing owners may buy their pro rata share on the same terms. |
| `protections.report_every_blocks` | Founders must post a signed update at least every 13,140 blocks (about 3 months). |
| `protections.conflict_disclosure` | Anyone with a conflict of interest must disclose it before a vote it touches. |
| `treasury.signers` | There is no treasury yet. When there is, its keys and signing threshold are set by amendment. |
| `treasury.spend_vote_above_sats` | Spending more than 10,000,000 sats in one decision needs a vote: more than half of the votes cast must be yes, at least 33.34% of all votes must take part. |
| `treasury.report_every_blocks` | A treasury report is due at least every 13,140 blocks (about 3 months). |
| `transfers.lockup_blocks` | Shares cannot change hands for 52,560 blocks (about 1 year) after they are issued, longer if the law requires. |
| `transfers.rofr_blocks` | Before shares go to an outsider, the company may buy them on the same terms within 2,016 blocks (about 2 weeks). |
| `transfers.holders` | Only holders the company has approved (for eligibility and the law) may hold shares. |
| `exits.drag_along_bp` | If owners of more than three quarters of the votes agree to sell the company, everyone sells on the same terms. |
| `exits.tag_along` | If anyone sells a controlling stake, every other owner may sell alongside on the same terms. |
| `exits.dissolve` | To dissolve, more than three quarters of the votes cast must be yes, at least half of all votes must take part. Then debts are paid, then share classes by rank, then the rest pro rata. |
| `decisions.amend.note` | Every change to this charter is a vote, shown as a redline before anyone signs. |

With a witness (`defaultCharter(address)`), the `witness` sentence reads instead: "Every signature
is published through a witness, key {address}, which lists it in a signed checkpoint. A signature
counts from when it was both anchored in Bitcoin and listed, so a record kept private and shown
later counts only from then. If the witness goes about 1 week (1,008 blocks) without a checkpoint,
it stops counting: signatures then count from their anchors alone, never from before that. The
witness cannot be changed."

**Redlines.** `redline(before, after)` pairs the two charters' sentences by `path` and marks each
`added`, `removed`, `changed` (same path, different text) or `same`, with the section taken from
the newer sentence when there is one. Because sentences are keyed by path, a change to
`decisions.founder_renew` shows as a change to the `founders.renewal_window_blocks` sentence,
which is where that rule is stated. A change to the `dissolve` rule shows twice: under
`decisions.dissolve` in "Who decides what" and under `exits.dissolve` in "Exits".

## 6. Lint

`lint(charter, context?)` returns findings `{ level, code, path, text }`. A finding never blocks
signing. The app shows `danger` findings at the point of signing so nobody signs one without
reading it.

The optional context describes the cap table at the height being checked: `founderVotes` (the
seated founders' combined voting weight), `totalVotes`, `founders` (how many) and `holders` (how
many). With it, `share` is `floor(founderVotes × 10,000 / totalVotes)` in basis points, and the
two context checks run only when `totalVotes` is above 0 and there are more holders than
founders.

| Code | Level | Path | Raised when |
|---|---|---|---|
| `no_witness` | danger | `witness` | `witness` is `null`: a ballot or entry signed and anchored in private can be shown later and undo a resolved vote or take an entry's place in the register. |
| `amend_by_founders` | danger | `decisions.amend` | `amend` is `{ "by": "founders" }`: every protection is at the founders' discretion. |
| `amend_weaker` | warn | `decisions.{k}` | `amend` is a vote, and some other vote rule has a higher threshold, or has founder consent that `amend` lacks. Whoever can amend can lower that rule first. Quorums are not compared. |
| `founders_judge_themselves` | danger | `decisions.founder_remove` | `founder_remove` or `founder_remove_cause` is `{ "by": "founders" }`. |
| `removal_needs_consent` | danger | `decisions.founder_remove` | `founder_remove` is a vote with founder consent, so the founder being removed must agree. |
| `self_renewal` | danger | `decisions.founder_renew` | `founder_renew` is `{ "by": "founders" }`: the term limit does not bind. |
| `cause_harder` | warn | `decisions.founder_remove_cause` | Both removals are votes and removal for cause has the higher threshold. |
| `minority_rule` | warn | `decisions.{k}` | A vote rule's threshold is below 5,000. |
| `no_quorum` | warn | `decisions.{k}` | `issue`, `amend`, `sale`, `dissolve` or `founder_remove` is a vote with quorum 0. |
| `supervote_forever` | danger | `classes[i].sunset` | A class has more than 1 vote per share and no sunset. |
| `supervote_long` | warn | `classes[i].sunset` | A sunset is more than 10 years (525,600 blocks) away. |
| `class_empty` | info | `classes[i].authorized` | A class authorizes 0 shares. |
| `long_term` | warn | `founders.term_blocks` | Terms are longer than 5 years (262,800 blocks). |
| `short_window` | warn | `founders.renewal_window_blocks` | The renewal window is under 1,008 blocks. |
| `short_votes` | warn | `voting.min_period_blocks` | Votes can close after fewer than 144 blocks. |
| `no_reports` | warn | `protections.report_every_blocks` | Founders owe no regular updates. |
| `no_preemption` | info | `protections.preemptive_rights` | No preemptive rights. |
| `single_signer` | warn | `treasury.signers` | Exactly one treasury signer. |
| `any_signer` | warn | `treasury.threshold` | More than one signer and a threshold of 1. |
| `founders_issue` | info | `decisions.issue` | `issue` is `{ "by": "founders" }`: fine before outside owners join, risky after. |
| `weak_drag` | warn | `exits.drag_along_bp` | Drag-along is above 0 and below 5,000: a minority can force a sale. |
| `entrenched` | danger | `decisions.founder_remove` | Context given; `founder_remove` is a vote; `share` is at least 10,000 minus its threshold. Owners cannot remove a founder without founders' own votes. |
| `founders_amend` | warn | `decisions.amend` | Context given; `amend` is a vote; `share` is above its threshold. Founders can amend alone. |

Findings come out in this order: the witness check, the amendment checks, the founder checks, the per-decision checks
(in the order of the `decisions` object's keys), the class checks, then the rest as listed, then
the two context checks.

`protocol/vectors/charter.json` holds seven charters with their sentences and findings; together
they raise every code above. None names a witness, so the vectors pin only the no-witness form of
the `witness` sentence. It also holds one redline.
