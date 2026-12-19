# Decisions

Each entry says what was decided, why, and what would change it. Newest last. Protocol decisions
are binding on every implementation: changing one is a protocol version change.

## D1. One protocol package, run in three places

The rules live in `protocol/`, pure TypeScript with no I/O. The server folds records with it, the
venture page folds them again in the visitor's browser, and `cohold-verify` folds them on the
command line. All three print the same state root.

Why: a verifiable system is only as good as the verifier people actually run. If the check runs on
every page view, a server that lies is caught by its own visitors, not only by the few who install
a tool. One implementation also means the spec and the code cannot drift apart unnoticed: the
test vectors in `protocol/vectors/` pin both.

Would change if: a second, independent implementation appears. Then the vectors become the
contract and the package becomes one implementation among several.

## D2. Records are canonical JSON plus one LF, and an id is their SHA-256

The same convention the OrangeCheck family uses for its signed documents. A record is stored and
served as the exact bytes that were signed, never re-serialized.

Why: anyone can recompute an id with standard tools, and two implementations cannot disagree about
what was signed.

## D3. Signatures are OC Stamp v1 envelopes over BIP-322

Every signer signs the record with a Bitcoin key, in an OC Stamp envelope with mime
`application/vnd.cohold.record+json`. Any address type BIP-322 covers is accepted.

Why: it reuses a published, wallet-tested format instead of inventing one, so a signature made in
Cohold can be checked by any OC Stamp verifier, and a holder can sign with the wallet they already
have.

## D4. Anchor each signature, not the record

The digest sent to OpenTimestamps is `sha256("cohold-sig:v1\n" + stampId + "\n" + signature)`.

Why: anchoring a record id or a stamp id proves only that someone knew the text by then. A signer
could anchor many alternative texts early and sign one of them later, then claim the signature was
that old. Anchoring the signature itself proves the signature existed by that block.

## D5. Time is block height

Vesting, founder terms, renewal windows, vote periods and deadlines are all counted in blocks.
Dates in the interface are estimates from block height, and say so.

Why: a block height is a clock nobody controls and anyone can check. A wall-clock time in a record
would have to be trusted.

## D6. Earliest anchor wins, and late is late

A record takes effect at the block where enough of its signatures are anchored. Among ballots from
one voter, the earliest-anchored counts. A ballot counts only if its anchor is at or before the
vote's closing height.

Why: without a trusted clock, the anchor is the only time a signature can prove. Letting the
earliest ballot win stops a voter from signing both ways and choosing later which one to publish.

## D7. Provisional and confirmed are shown side by side

Confirmed state uses only anchored signatures. Provisional state also counts signatures still
waiting for their first Bitcoin block (usually one to a few hours).

Why: people need to see a vote they just cast, but no one should mistake an unanchored signature
for a settled one. The venture page labels which state it shows, and the verifier prints both.

## D8. A registrar gates ownership changes, never governance

The charter names a registrar group (by default the founders, k of n). New shares, transfers and
key changes need its signature. Proposals, ballots and resolutions do not.

Why: the legal register must have one accountable writer (see the research on Delaware section 224
and the 2026 transfer agent proposal: one party keeps exclusive control). Governance must stay
open, or a registrar could block the vote that removes them.

## D9. Founders are bound by the same charter

Founder seats have terms that lapse unless owners renew them, owners can remove founders with or
without cause, and losing a seat never takes vested shares. The defaults are set to protect
backers, and lint flags changes that entrench founders.

Why: this is the point of Cohold. A charter that founders can quietly escape is a promise, not a
rule.

## D10. Signing keys come from a passkey

The browser asks the passkey for its PRF output, derives a secp256k1 key with HKDF, and signs
there. The key is never stored and never leaves the browser. A device key in local storage is the
fallback where PRF is missing, and any Bitcoin wallet can sign by pasting a BIP-322 signature.

Why: "first signature in two minutes" rules out seed phrases and wallet installs. A passkey is
already backed up by the person's platform. The trade-off is that the key is tied to the host name
(see the threat model).

## D11. Sign-in is separate from signing

People sign in by email code, by passkey alone, or with OrangeCheck. Signing keys are linked to a
person after they prove control by signing a challenge. Sessions decide what someone may see and
draft; only signatures decide what is true.

Why: Cohold's server could be wrong or compromised, and the register must not depend on it. A
stolen session can read drafts but cannot sign a record.

## D12. Phase 1 raises nothing

Cohold today runs charters, founder shares, vesting and binding votes. It lists no offerings,
matches no investors and touches no money.

Why: the research finds Phase 1 needs no SEC or FINRA registration only while Cohold stays out of
offerings. Raising needs an exemption, likely a registered portal or transfer agent partner, and
counsel.

## D13. Phase 2 settles with a locked assurance contract

Each backer locks their own sats in a Taproot output whose every spend path needs their key. Their
wallet pre-signs one `SIGHASH_ALL|ANYONECANPAY` payment valid only in a transaction that pays the
full target to the venture, plus two refunds. Fallback: the same transaction with unlocked inputs.

Why: it gives all-or-nothing enforced by signatures, works on Bitcoin today, and Cohold never holds
anything. Details and numbers: `docs/research/SETTLEMENT.md`. Open legal question: whether a lock
fits Reg CF's rule on who may hold investor funds.

## D14. Next.js on Vercel, Postgres as storage

The app is Next.js with server components and a nonce CSP. Postgres stores records, signatures and
proofs exactly as received, plus app state (people, drafts, invites). Everything derived, like the
cap table, is recomputed from records.

Why: fast to build and run, and nothing about the register depends on the host. The database is a
cache of public, signed data plus private drafts. If it vanished, every published venture could be
rebuilt from any copy of its bundle.

## D15. Bitcoin only, MIT licensed

No token, no other chain. Code is MIT.

Why: the brief's principles. A token would be a second asset to explain, regulate and secure, and
the point is that ownership is legal equity, not a coin.

## D16. A record counts from when it was published, not only from when it was anchored

An OpenTimestamps anchor proves a record existed by some block. It never proves anyone else could
see it then. So a signer can sign a ballot or a register entry, anchor it privately, keep it, and
reveal it after others have built on what they could see (THREAT_MODEL T5). "Earliest anchor wins"
then lets the hidden record reopen a resolved vote or take a slot in the register. No rule that
looks only at anchors can stop this: a challenge window, a fixed ballot set or a competing
resolution can each be beaten by the same trick applied one level up.

Decision: a publication witness, built into protocol version 1 (`docs/specs/REGISTER.md` section
15). A signature counts from the later of its own anchor and the first witness checkpoint that
lists it, so a record withheld and revealed late takes effect late: a ballot revealed after the
close does not count, and an entry revealed after its slot was taken loses it.

- **One witness, named in the charter, fixed for life.** `witness` is `null` or
  `{ address, grace_blocks }`, and no amendment can change it. Charters made on cohold.space name
  its witness key.
- **Chained checkpoints that list signatures.** The witness signs `checkpoint` records, each naming
  its previous one and listing the signatures it published since, as `<record id>:<address>`. A
  checkpoint counts from the earliest anchor among itself and the checkpoints after it, which
  commit to it by id, so one proof that never completes does not end the chain. It lists
  signatures rather than record ids because a
  record can be public while one of its signatures is not: listed by record id, a co-signer could
  keep their signature back, anchored early in private, and later complete the public record at
  that early time.
- **The earliest branch counts.** Two checkpoints after the same one prove the witness
  equivocated, and anyone can show it. The fold counts the earliest and lists the others as
  issues.
- **Heartbeat and grace.** The witness checkpoints at least every `grace_blocks` (144 to 52,560;
  1,008 by default), even with nothing new; cohold.space does so every 144 blocks. After a longer
  silence the witness stops counting for that venture for good: signatures count from their
  anchors again, never from before the silence ran out, and its later checkpoints never count.
- **Confirmed folds judge silence.** A gap between two checkpoints is a fact of the records and
  counts in every fold. The silence since the last one depends on how far ahead a fold looks, so
  only a confirmed fold judges it; a provisional fold shows signatures not listed yet as pending.
- **No witness is allowed, and marked.** A charter with `witness: null` keeps the anchors-only
  rule, and lint marks it danger (`no_witness`).
- **Receipts are not built.** A signed receipt to whoever submits a record, promising it will be
  listed by a stated height, would make a refusal provable. It is planned.

The witness is trusted for two things: availability, meaning it publishes every signature it
lists, and keeping one chain. It holds no key that signs records, so it cannot forge one. It can
refuse to list a record. It cannot backdate one unseen: it would have to sign two checkpoints
after the same one, which is lasting proof, or list a signature it keeps hidden, which every fold
shows as `unpublished` for as long as the record stays hidden.

This stays protocol version 1 (`"cohold": 1`): no real venture existed when it was built, and the
one stored venture, the demo, is being formed again under it.

Why: it is the smallest change that makes "the fold sees what everyone saw" true, while trusting
the witness only to publish what it lists and keep one chain. Independent or multiple witnesses,
changing a witness, and receipts stay open (OPEN_QUESTIONS 11).

## D17. Every account gets an orangecheck identity, without asking

Cohold signs people in by email code, by a key made from a passkey, and with orangecheck. Since
2026-12-11 it is also an orangecheck integrator in the full sense: its own project on ochk.app
(`pk_test_WG2o6KbZ95CftADM`, origin https://cohold.space, verified by meta tag), held by an
account Cohold made for it (a wallet key in the operator's `.env` only), as orangecheck's onboarding
asks of the owner's sites.

- **Connect, seamless.** Everyone who joins or signs in by email or key gets an orangecheck
  identity through OC Connect, made from their random Cohold id alone. Cohold sends no email and
  no name, so there is nothing for anyone to consent to sharing, and no box to tick. People who
  sign in with orangecheck already have an identity and are never given a second one.
- **Claim, or ignore.** /key shows the identity and mints a claim link after a fresh sign-in. A
  claimed identity joins the person's own orangecheck account; Cohold is never told that account's
  did, so they link it on /key to sign in with it here.
- **Sign out everywhere reaches Cohold.** Sessions started by orangecheck end within about two
  minutes of the person ending them at orangecheck.
- **Live, paying nobody.** Since 2026-12-11 the project is live: orangecheck let a project that
  pays nobody go live once its domain is verified. Going live changed only the mode; the key keeps
  its `pk_test_` prefix, and the signing secret and Connect key are untouched. Popup sign-in and
  Connect never read the mode. Native (in-app) sign-in stays off.

Why: the owner asked for orangecheck to wrap Cohold's own login, so each account has a portable
identity beside its Bitcoin keys, with no step for the person. Sending only a random id keeps that
from becoming a way to learn who uses Cohold.


## D18. The fold follows its spec where the two disagreed, without a new version

A review of the fold on 2026-12-19 found three places where `protocol/src/fold.ts` did not do what
the specs say:

- **A late renewal.** REGISTER §8.4: a founder renewed after their term ran out starts the new term
  where the old one ended, and "lapses are then processed again up to e". The fold skipped that
  pass, so a renewal recorded more than a full term late left the seat seated past its new term's
  end, until the next fold height found it lapsed. Now the lapse is counted at the renewal's own
  height, at the new term's end.
- **A restore into a dropped class.** CHARTER §3: a late renewal's restored shares must fit their
  class. The fold checked only classes still in the charter, so a renewal after an amendment
  dropped a class put shares back into a class the charter no longer had. Such a renewal is now
  refused.
- **A ballot seen from the past.** REGISTER §10.2: a signature anchored after the fold's height
  is "treated as not anchored yet". A provisional fold at a past height counted a ballot never
  anchored, from its proposal's height, but not one anchored later. Both now count alike.

Each changes state only in those cases. Every live venture folds to the same state roots with and
without the change (checked against each one's bundle with real anchors, in both views, at 410
heights from its formation to one and four years ahead), and no test vector moves, so records and roots already signed are
untouched. That is why this is a fix to the implementation and not a protocol version: the
version is what the specs say, and the specs did not change.

Why: anyone verifying a venture reads the specs, and the fold must be what they read. A gap
between the two is a bug in the fold.
