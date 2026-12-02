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

Decision: the next protocol version adds a publication witness. A witness signs and anchors a
checkpoint every few blocks: the hash of every record id it holds for the venture, chained to its
previous checkpoint. A record's effective height becomes the later of its own anchor and the first
checkpoint that includes it. A record withheld and revealed late takes effect late, so a ballot
revealed after the close does not count and an entry revealed after its slot was taken loses it.

The witness can refuse to include a record (censorship), but it cannot forge, backdate or reorder
anything: it holds no keys that sign records, and two conflicting checkpoint chains are proof of
misbehavior anyone can show. To make refusal provable too, the witness hands a signed receipt to
whoever submits a record, promising inclusion by a stated height.

Until then (protocol v1), cohold.space is the witness in practice: it accepts only register entries
that extend the head it shows, and it stores only the anchors it submitted itself when a signature
arrived, so a record revealed late gets a late anchor there. A verifier given records from anywhere
else can still compute a different state, and by v1's rules it is right. The verifier and the
threat model say so.

Why: it is the smallest change that makes "the fold sees what everyone saw" true, without trusting
the witness with anything but availability. Who the default witness is stays open
(OPEN_QUESTIONS 11).
