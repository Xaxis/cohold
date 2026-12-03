# Cohold specs and test vectors

These documents say exactly what a Cohold record is and how a venture's state follows from its
records, so that anyone can build a second implementation and check it against the first. The
reference implementation is `protocol/src/`. Where a spec and the code disagree, the code is the
reference, and the disagreement belongs in the "Open issues" list at the end of REGISTER.md.

## Specs

**[RECORDS.md](RECORDS.md): formats, bytes and signatures.** The canonical JSON subset Cohold
uses, and why it accepts only integers. How a record becomes bytes (canonical JSON plus one LF)
and an id (their SHA-256). Every record type and field, with the limits the parser enforces.
How a record is signed (an OC Stamp v1 envelope, BIP-322, the address types that can sign), why
the signature digest and not the stamp id is anchored, how an OpenTimestamps proof becomes an
anchor height (including the proof-of-work check on block headers), and how a verifier checks a
bundle.

**[CHARTER.md](CHARTER.md): the rules as data.** Every charter field, what it means, its limits
and its default. Which fields the fold enforces and which are declared only. How each rule
renders as a plain sentence, the full rendering of the default charter, how redlines pair
sentences, and every lint code with the condition that raises it.

**[REGISTER.md](REGISTER.md): signatures, time and the fold.** Who must sign each record,
including the registrar threshold. How a record completes (the `k`-th smallest anchor in each
group), how an entry's effective height follows, how forks resolve, and how confirmed and
provisional folds differ. Validation and enactment for each entry type, founder seats (terms,
lapses, renewal, removal, key changes), vesting arithmetic, vote snapshots, ballots and the
effective close, counting rules, resolutions, updates, the state root, and the publication
witness: how its checkpoints chain, when a signature counts once listed, equivocation and
silence. It ends with the open issues found while writing these specs.

## Vectors

The vectors are JSON files in `protocol/vectors/`, written by `node protocol/scripts/vectors.ts`
(also `pnpm vectors`). The generator is deterministic: two runs give the same bytes. Each file has
`cohold_vectors: 1`, its name, and a `description` that explains its layout.
`protocol/test/vectors.test.ts` regenerates nothing: it reads every file and checks it against
the reference code (`cd protocol && node --test test/*.test.ts`). After a deliberate protocol
change, regenerate the vectors and review the diff: every changed root is a changed outcome.

**canonical.json (48).** Canonical JSON text cases: input text, the canonical text (or the
error and its path), and whether the input was already canonical, including a lone surrogate in a
key (refused). A `js_only` list covers values only a JavaScript caller can pass, such as
`undefined`, `NaN`, a `Date`, a sparse array (refused) and an object without a prototype.

**records.json (20).** One record of every type and every action, a witness checkpoint included,
each with its body, the exact record text (canonical JSON plus LF), its SHA-256 and its id. The
first is the formation; the others belong to its venture.

**parse.json (91).** Refusals by the record parser. Each case names a base record in
records.json, a path to change or drop, and the error path and message expected. An `addresses`
list checks which Bitcoin addresses a record may name, and why the rest are refused.

**stamps.json (14).** Real signatures. Private keys for the test signers (never use them for
anything else), a record signed by two founders with each envelope, signed message, signature
digest and canonical signature, a P2WPKH signer, three spellings of one signature that share a
digest, and eight refusals with their exact reasons, among them a wrong content length and a
testnet signer.

**vesting.json (52).** Thirteen lots, from plain schedules to milestones, deadlines, stops with
and without cancellation, and acceleration. For each, `vestedAt` and `nextVestingHeight` at
chosen heights: 52 checks in all.

**count.json (20).** The counting function at its boundaries: thresholds and quorums met by one
vote or missed by one, deadline against consent, founder consent, founders-only rules, and
weights large enough to need exact arithmetic.

**charter.json (9).** Eight charters with their plain-language sentences and lint findings,
from the default to a founder-friendly charter that raises most codes. The default with a host
witness raises nothing and gives the witness sentence; the others name none, so each raises
`no_witness` and gives the sentence's no-witness form. Between them they raise every lint code and every form of the registrar
sentence. One redline shows three changes and a new clause.

**venture.json (10).** A small venture end to end, as a bundle with real stamps and real
OpenTimestamps proofs anchored to fixture block headers. Ten folds walk it through formation, a
vote, an issue, a milestone, a resignation, a pending proposal (confirmed and provisional), a
lapse and the end of every schedule, each with its summary, state root and state. The fixture
headers carry no proof of work, so check them for the Merkle root only.

**refusals.json (36).** Thirty-five scenarios of records the fold refuses, or holds back, and
why: late ballots, wrong tallies, unsigned or mismatched issues, forks, heights, minimum periods,
the effective close, consent resolutions, milestones and formations. Each fold gives the error or
the state root and state.

**seats.json (22).** Seventeen scenarios of founder seats over time: removal with and without
cause, `keep_vesting`, lapse, renewal inside and before the window, late renewal, appointment,
rekey, resignation, removal and renewal across a key change, the registrar threshold (a founder's
own key never counts toward their own rekey), and which updates count.

**rules.json (19).** Sixteen scenarios of the rules a second implementation is most likely to get
wrong: the register is the same whatever order the records arrive in, copies of a record merge,
an entry without its signatures has no effect, a provisional projection never moves when records
took effect, ballots follow their anchors and their holders across key changes, a founder with
no votes still gives consent, and actions are checked again when a resolution enacts them. The
vector test folds every scenario in refusals.json, seats.json, rules.json and witness.json in
reverse order and in eight seeded random orders, and expects the same root each time.

**witness.json (11).** Six scenarios of the publication witness. Without a witness, a ballot
anchored before the close but shown after the resolution undoes it; with one, the same ballot
counts from the checkpoint that first lists it, after the close, so the resolution stands. An
entry anchored first but published later does not take the slot. A witness silent past its grace
stops counting: signatures it never listed count from their anchors, never from before the
silence ran out, and its later checkpoints do not count, even in a provisional fold far ahead. A
witness that signs two checkpoints after the same one has the earliest counted and the other
listed as proof, and a checkpoint signed by another key has no effect. A checkpoint whose proof
never completes counts from its next anchored descendant, and one anchored below the height it
declares counts from its anchor. Each state also carries
`witness`: the chain as the fold counts it.
