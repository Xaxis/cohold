# Cohold records: formats, bytes and signatures

Status: protocol version 1 (`"cohold": 1`). The reference implementation is `protocol/src/`:
`canonical.ts`, `records.ts`, `parse.ts` and `bundle.ts`. Where this text and the code disagree,
the code is the reference; known gaps are listed under "Open issues" at the end of
[REGISTER.md](REGISTER.md). Test vectors are in `protocol/vectors/` (see [README.md](README.md)).

The key words MUST, MUST NOT, SHOULD and MAY mean what RFC 2119 says they mean. MUST marks
something the reference code enforces.

## 1. In one page

- A record is a JSON object called its **body**. There are ten types: `formation`, six register
  entries (`issue`, `proposal`, `resolution`, `milestone`, `rekey`, `resign`) and three detached
  statements (`ballot`, `update`, `checkpoint`).
- A record's **bytes** are its canonical JSON (section 3) followed by one LF (`0x0a`).
- A record's **id** is the SHA-256 of its bytes, as 64 lowercase hex characters. The venture's id
  is the id of its formation record.
- A **signature** on a record is an OC Stamp v1 envelope over the record's bytes, with media type
  `application/vnd.cohold.record+json`, signed with BIP-322 by a Bitcoin address.
- What gets **anchored** to Bitcoin is not the stamp id but the **signature digest**:
  `sha256("cohold-sig:v1\n" + stampId + "\n" + canonicalSig)`. A signature counts from the
  first Bitcoin block that anchors its digest (section 9). When the charter names a publication
  witness, it counts from the later of that and the first witness checkpoint that lists it
  ([REGISTER.md](REGISTER.md) section 15).
- A **bundle** is everything a verifier needs: every body, every stamp, and an OpenTimestamps
  proof per digest. A verifier parses each body, recomputes its id, checks each stamp, checks each
  proof against block headers it trusts, then folds the records ([REGISTER.md](REGISTER.md)).

## 2. Conventions

| Term | Meaning |
|---|---|
| Integer | A JSON number that is a safe integer: no fraction, no exponent in canonical form, and between -(2^53 - 1) and 2^53 - 1. Every number in a record is an integer. |
| Height | A Bitcoin block height, an integer from 0 to 10,000,000 (`MAX_HEIGHT`). |
| Blocks | A span of blocks, an integer from 0 to 10,000,000 unless stated. 144 blocks is about a day, 1,008 a week, 4,380 a month, 52,560 a year. |
| Basis points (bp) | An integer from 0 to 10,000. 5,000 is one half; 10,000 is all. |
| Shares | An integer from 1 to 10^12 (`MAX_SHARES`). |
| Hex id | Exactly 64 lowercase hex characters, `^[0-9a-f]{64}$`. Record ids, document hashes, `register_ref`. |
| Text(a, b) | A string of at least `a` and at most `b` characters that is well-formed (no lone surrogate: "must be well-formed text") and already in Unicode NFC. Length is counted in UTF-16 code units (JavaScript `length`), so a character outside the BMP counts 2. |
| Address | A Bitcoin address in the form section 5 accepts. Addresses are compared as exact strings. |

Objects in a body MUST have exactly the listed fields: an unknown field is refused, and so is a
missing one. A field may be `null` only where this text says so. The parser reports the first
problem it meets, with the path of the field (for example
`body.charter.founders.term_blocks`); `protocol/vectors/parse.json` pins those paths and messages.

## 3. Canonical JSON

Cohold's canonical JSON is RFC 8785 (JCS) restricted to the values records use. Restricting it to
integers means two implementations either produce the same bytes or one of them refuses.

**Allowed values**

- `null`, `true`, `false`.
- Strings that are well-formed UTF-16: a lone surrogate MUST be refused, in a string value
  ("string has a lone surrogate") and in an object key ("key has a lone surrogate"). It has no
  UTF-8 form, so it could not be hashed as written.
- Safe integers. A fraction (`1.5`), an unsafe integer (`9007199254740992`, `1e21`), and anything
  that is not finite MUST be refused. Note that `1.0` and `1e2` are integers once parsed, so their
  canonical forms are `1` and `100`; such input is accepted but is not canonical text.
- Arrays without holes. A sparse array (JavaScript `[1, , 3]`) MUST be refused ("arrays must not
  have holes"): skipping the hole or writing `null` would change the value.
- Plain objects. In JavaScript terms, an object whose prototype is `Object.prototype` or `null`.
  A `Date`, `Map` or class instance MUST be refused, as MUST `undefined` (also as an object field
  value or array element), `bigint`, functions and symbols.

**Encoding**

- No whitespace outside strings. No trailing newline: the canonical text ends at its last `}`,
  `]` or value.
- Object members are sorted by key, comparing keys as sequences of UTF-16 code units (RFC 8785
  section 3.2.3). This is not code point order: `"😀"` (U+1F600) sorts before
  `"Ａ"` (U+FF21).
- Arrays keep their order.
- Integers are written in decimal with no exponent, no leading zeros and no plus sign. `-0` is
  written `0`.
- Strings are written as ECMAScript `JSON.stringify` writes them, which is what RFC 8785
  specifies: `"` and `\` are escaped; U+0008, U+000C, U+000A, U+000D and U+0009 use the short
  escapes `\b \f \n \r \t`; every other character below U+0020 is written `\u00xx` with lowercase
  hex; every other character, including U+007F, U+2028, U+2029, `/` and non-ASCII text, is written
  as itself in UTF-8.
- The bytes are the UTF-8 encoding of that text.

Canonical JSON does not normalize text. A decomposed `"é"` is valid canonical JSON; the
record parser refuses it separately because record text MUST be NFC (section 2).

**Canonical text check.** Text is canonical when parsing it and re-encoding it gives the same
text (`isCanonicalText`). Duplicate keys, extra whitespace, unsorted keys, escapes that are not
needed and non-canonical numbers all fail this check.

| Input text | Canonical text |
|---|---|
| `{"b":1,"a":2}` | `{"a":2,"b":1}` |
| ` { "a" : [ 1 , { "c" : null , "b" : true } ] } ` | `{"a":[1,{"b":true,"c":null}]}` |
| `-0` | `0` |
| `"Abc"` | `"Abc"` |
| `"\u0000\u0007\u001f"` | `"\u0000\u0007\u001f"` |
| `{"a":1,"a":2}` | `{"a":2}` (a JSON parser keeps the last; the input is not canonical) |
| `1.5`, `9007199254740992`, `"\ud800"` | refused |

`protocol/vectors/canonical.json` has 48 cases, including values only a JavaScript caller can
pass.

## 4. Record bytes and ids

- A record's bytes MUST be the UTF-8 encoding of its canonical JSON followed by exactly one LF
  (`0x0a`).
- A record's id MUST be the SHA-256 of those bytes, written as 64 lowercase hex characters.
- The id is computed from the body as parsed (section 6), never taken from anywhere else. A
  bundle does not carry ids at all.
- Because an OC Stamp commits to `sha256:<hex>` of the content, a record's id is exactly the
  content hash in every stamp on it.
- The **venture id** is the id of the venture's formation record. Every other record names it in
  its `venture` field.
- A **lot** is one issuance. Its id is `<record id>:<index>`: the id of the formation or `issue`
  record that created it, a colon, and the issuance's 0-based position in that record's
  `issuances` array in decimal. Lot ids match `^[0-9a-f]{64}:\d{1,4}$`.

## 5. Addresses

An address in a record MUST be a mainnet Bitcoin address of one of these forms:

| Form | Prefix | Notes |
|---|---|---|
| P2TR | `bc1p` | Bech32m, witness version 1, 32-byte program. Signs with BIP-322 when single-key (BIP-86). |
| P2WPKH | `bc1q` | Bech32, witness version 0, 20-byte program. Signs with BIP-322. |
| P2SH | `3` | Base58Check. Only a P2SH-P2WPKH address can actually produce a signature. |
| P2PKH | `1` | Base58Check. Signs with a legacy BIP-137 signature. |

Refused: P2WSH (`bc1q` with a 32-byte program: "P2WSH addresses cannot sign"), testnet and regtest
addresses, witness versions other than 0 and 1, bech32 in upper or mixed case, and anything
longer than 90 characters. Bech32 addresses MUST be written in lowercase, so one key never has two
spellings. A record never names a key any other way.

## 6. Record types

Every body has `"cohold": 1` (any other value is refused with "unsupported version") and a
`type`. Sizes below are inclusive.

### 6.1 Formation

The record that creates a venture. Its id is the venture id.

| Field | Type | Rule |
|---|---|---|
| `cohold` | 1 | |
| `type` | `"formation"` | |
| `name` | Text(1, 80) | The venture's name as people know it. |
| `nonce` | string | Exactly 32 lowercase hex characters, chosen at random so two ventures never share an id. |
| `height` | Height | The tip the signers saw. Founder terms count from here. |
| `entity` | Entity or `null` | The legal entity, if any. |
| `founders` | array of FounderSeat | 1 to 12 seats. No two seats share an address. |
| `charter` | Charter | The rules. See [CHARTER.md](CHARTER.md). |
| `issuances` | array of Issuance | 0 to 200 lots issued at formation. |

**Entity**

| Field | Type | Rule |
|---|---|---|
| `legal_name` | Text(1, 200) | |
| `jurisdiction` | Text(2, 12) | ISO 3166-2 style, for example `US-DE`, `US-WY`, `KY`. Not checked against a list. |
| `form` | string | One of `c_corp`, `llc`, `duna`, `dao_llc`, `foundation`, `cooperative`, `other`. |
| `registration` | Text(0, 120) | Registration number, may be empty. |
| `documents` | array | 0 to 30 of `{ "title": Text(1, 200), "sha256": hex id }`: formation documents by hash. |

**FounderSeat**: `{ "address": Address, "name": Text(1, 80), "role": Text(1, 80) }`.

### 6.2 Issuance and vesting

An issuance creates one lot of shares for one holder.

| Field | Type | Rule |
|---|---|---|
| `holder` | Address | |
| `name` | Text(1, 80) | A display name the holder chose. Never a legal name. |
| `class` | Text(1, 24) | MUST name a share class in the charter. The parser does not check this; the fold does. |
| `shares` | Shares | |
| `vesting` | Vesting or `null` | `null`: fully vested on issue. |
| `register_ref` | string | `""`, or the hex SHA-256 of the holder's salted private register entry. |

**Vesting**

| Field | Type | Rule |
|---|---|---|
| `start` | Height | Vesting commencement. |
| `cliff_blocks` | Blocks | MUST NOT exceed `duration_blocks`. |
| `duration_blocks` | Blocks | 0 means every time-based share vests at `start`. |
| `period_blocks` | 1 to 10,000,000 | The step. When `duration_blocks` is above 0, MUST NOT exceed it. |
| `milestones` | array of Milestone | 0 to 20. Ids unique within the lot. Their shares together MUST NOT exceed the lot's `shares`; they come out of the lot, and the rest vests by time. |

**Milestone**

| Field | Type | Rule |
|---|---|---|
| `id` | string | `^[a-z0-9_-]{1,32}$`. |
| `title` | Text(1, 200) | |
| `shares` | Shares | |
| `resolver` | object | `{ "by": "vote" }` (a holder vote, decision `milestone`) or `{ "by": "signature", "address": Address }` (one named counterparty signs a `milestone` record). |
| `deadline` | Height or `null` | If not resolved by then, the milestone's shares can never vest. `null`: no deadline. |

### 6.3 Register entries

Register entries form a chain: each names the entry it follows in `prev` (the first names the
formation). Every register entry has these fields first:

| Field | Type | Rule |
|---|---|---|
| `cohold` | 1 | |
| `type` | string | One of the six below. |
| `venture` | hex id | The formation's id. |
| `prev` | hex id | The entry this one follows. |
| `height` | Height | The tip the signer saw. See [REGISTER.md](REGISTER.md) for how it is bounded. |

**issue**: records new lots.

| Field | Type | Rule |
|---|---|---|
| `authority` | `"founders"` or hex id | `"founders"`: every seated founder signs. A record id: the resolution that authorized it. |
| `issuances` | array of Issuance | 1 to 200. |

**proposal**: opens a vote.

| Field | Type | Rule |
|---|---|---|
| `decision` | string | One of `general`, `spend`, `issue`, `amend`, `founder_renew`, `founder_remove`, `founder_remove_cause`, `founder_appoint`, `milestone`, `sale`, `dissolve`. |
| `title` | Text(1, 200) | |
| `text` | Text(0, 20000) | |
| `action` | Action or `null` | What a passed vote enacts. |
| `closes` | Height | Ballots anchored at or before this height count. |

**Action**, by `type`:

| `type` | Other fields |
|---|---|
| `amend` | `charter`: a full Charter. |
| `issue` | `issuances`: 1 to 200 Issuance. |
| `remove_founder` | `address`: Address. |
| `appoint_founder` | `founder`: FounderSeat. |
| `renew_founder` | `address`: Address; `term`: integer 1 to 10,000. |
| `milestone` | `lot`: Text(1, 70) matching the lot id pattern; `milestone`: Text(1, 32). |
| `spend` | `sats`: integer 1 to 2,100,000,000,000,000; `to`: Text(1, 120); `purpose`: Text(1, 1000). |

Which decision each action needs is a fold rule, not a parse rule ([REGISTER.md](REGISTER.md)).

**resolution**: records the outcome of a proposal.

| Field | Type | Rule |
|---|---|---|
| `proposal` | hex id | |
| `basis` | string | `"deadline"` (counted after the close) or `"consent"` (yes votes already carry it). |
| `ballots` | array of hex id | 0 to 100,000 ballot ids, strictly ascending (sorted and unique). |
| `tally` | object | `{ "yes", "no", "abstain", "total" }`: integers from 0 to 2^53 - 1; `"passed"`: boolean. |

**milestone**: a named counterparty says a milestone happened.

| Field | Type | Rule |
|---|---|---|
| `lot` | Text(1, 70) | Matches `^[0-9a-f]{64}:\d{1,4}$`. |
| `milestone` | Text(1, 32) | The milestone's id. Not checked against the id pattern here; the fold looks it up. |
| `evidence` | Text(0, 2000) | |

**rekey**: moves holdings and any seat from one address to another.

| Field | Type | Rule |
|---|---|---|
| `from` | Address | |
| `to` | Address | MUST differ from `from`. |

**resign**: `{ "address": Address }`, a founder giving up their seat.

### 6.4 Detached statements

These are not in the register chain. Ballots and updates have no `prev`; a checkpoint's `prev`
names the witness's previous checkpoint, never a register entry.

**ballot**: `{ "cohold": 1, "type": "ballot", "venture": hex id, "proposal": hex id, "voter":
Address, "choice": "yes" | "no" | "abstain" }`. A ballot has no height field: its time is the
Bitcoin block that anchors its signature.

**update**: `{ "cohold": 1, "type": "update", "venture": hex id, "title": Text(1, 200), "text":
Text(1, 50000), "height": Height }`. A founder's signed report to owners.

**checkpoint**: the signatures a publication witness has published for a venture since its
previous checkpoint. Only the charter's witness signs it; how the fold uses it is in
[REGISTER.md](REGISTER.md) section 15.

| Field | Type | Rule |
|---|---|---|
| `cohold` | 1 | |
| `type` | `"checkpoint"` | |
| `venture` | hex id | The formation's id. |
| `prev` | hex id or `null` | The witness's previous checkpoint for this venture; `null` for its first. |
| `height` | Height | The tip the witness saw. |
| `seen` | array of string | 0 to 10,000 signatures, each `<record id>:<address>`: a hex id, a colon and an address in the form section 5 accepts ("expected <record id>:<address>"). At most 200 characters each. Strictly ascending as strings, so sorted and each listed once ("must be sorted and listed once"). |

A checkpoint lists signatures, not records, so each signer of a record is listed on their own.

`protocol/vectors/records.json` has one record of each type and each action, with bytes and id.

## 7. Signatures

A signature on a record is an **OC Stamp v1 envelope** over the record's bytes.

| Envelope field | Value |
|---|---|
| `v` | `1` |
| `kind` | `"stamp"` |
| `id` | The stamp id: SHA-256 of the canonical message below, 64 lowercase hex. |
| `content.hash` | `"sha256:"` + the record id. |
| `content.length` | The byte length of the record's bytes. |
| `content.mime` | `"application/vnd.cohold.record+json"`. |
| `content.ref` | `null` when Cohold signs. Not checked. |
| `signer.address` | The signing address. |
| `signer.alg` | `"bip322"`. |
| `signed_at` | `YYYY-MM-DDTHH:MM:SSZ` or `YYYY-MM-DDTHH:MM:SS.sssZ`, a real UTC instant. |
| `stake` | `null` when Cohold signs. Not checked. |
| `ots` | `null` when Cohold signs. Cohold takes no height from it (section 9). |
| `sig.alg` | `"bip322"`. |
| `sig.pubkey` | MUST equal `signer.address`. |
| `sig.value` | The BIP-322 signature, base64. |

**The canonical message** is six lines joined by LF, with no trailing LF:

```
oc-stamp:v1
address: <signer address>
content_hash: sha256:<record id>
content_length: <byte length>
content_mime: application/vnd.cohold.record+json
signed_at: <signed_at>
```

The stamp id is the SHA-256 of that text in UTF-8. The wallet signs the stamp id, as its 64 hex
characters of text, with BIP-322. An app SHOULD show the signer the whole record and this message
before asking for a signature (`stampMessage`): no blind signing.

**Accepted signatures.** A BIP-322 "simple" signature (with or without the `smp` prefix of the
finalized BIP) from a P2WPKH, P2SH-P2WPKH or single-key P2TR address, or a legacy BIP-137
signature (always, for P2PKH). BIP-322 "full" and "proof of funds" signatures are refused.
Signatures need not be deterministic. The vectors use deterministic ones so they can be
reproduced.

**Checking a stamp against a record** (`checkSignature`). A stamp is valid for a body when all of
these hold, in this order:

1. `content.mime` is `application/vnd.cohold.record+json`. Otherwise: "not stamped as a Cohold
   record".
2. `content.length` is the record's real byte length. Otherwise: "the stamp's content length does
   not match the record". The hash already binds the content, but the message a signer approves
   states the length too, so it must be true.
3. `signer.address` is a mainnet address. Otherwise: "the signer is not a mainnet Bitcoin
   address". A testnet or regtest key could otherwise meet a requirement anyone may meet (a
   resolution).
4. `v` is 1 (`E_UNSUPPORTED_VERSION`).
5. The envelope is well formed: `kind` is `"stamp"`; `id` is 64 lowercase hex; `content.hash`
   starts with `sha256:`; `content.length` is a non-negative integer; `content.mime` is not
   empty; `signer.alg` is `"bip322"`; `signer.address` equals `sig.pubkey`; `signed_at` has one of
   the two forms and is a real instant; `sig.alg` is `"bip322"` and `sig.value` is a string
   (`E_MALFORMED`).
6. The canonical message rebuilt from the envelope's own fields hashes to `id` (`E_BAD_ID`). So
   relabelling the signer changes the id.
7. `sig.value` is a valid BIP-322 signature of `id` by `signer.address` (`E_BAD_SIG`).
8. If `ots.status` is `"confirmed"`, it carries a block height and hash (`E_BAD_ANCHOR`).
   Otherwise `ots` is ignored.
9. `content.hash` equals `sha256:` + the SHA-256 of the record's bytes (`E_BAD_CONTENT`).
10. `sig.value` has a canonical form (section 8).

A failed check from steps 4 to 9 reads `<code>: <message>`. `protocol/vectors/stamps.json` pins
the reason for eight refusals.

Not checked: `content.ref`, `stake`, and what `signed_at` says. `signed_at` is the signer's own claim and carries no weight:
Cohold's clock is Bitcoin blocks.

The address that signs is whatever the stamp names. A stamp from an address the record does not
need is still valid but counts for nothing, except toward a requirement anyone may meet (a
resolution; see [REGISTER.md](REGISTER.md)). The stamp check refuses non-mainnet signers (step
3) but does not otherwise apply section 5.

## 8. The signature digest

```
canonicalSig = canonicalSignature(sig.value)
digest       = hex(sha256(utf8("cohold-sig:v1\n" + stampId + "\n" + canonicalSig)))
```

**Canonical signature.** Remove an `smp` prefix if there is one; decode the rest as base64,
standard or URL-safe, with or without padding, ignoring whitespace; re-encode the bytes as
standard padded base64. Every spelling of the same signature bytes has one canonical form, so
its digest, and the anchor on that digest, survive re-encoding. `stamps.json` shows three
spellings with one digest.

**Why the digest and not the stamp id is anchored.** The stamp id covers the record, the signer
and `signed_at`, but not the signature. Anyone who holds a key can compute stamp ids without
signing anything. If stamp ids were anchored, a voter could build a "yes" ballot and a "no"
ballot, anchor both stamp ids before the vote closes, wait for the result, and only then sign the
one that suits them: the anchor would date a signature that did not yet exist. The digest
includes the signature itself, so its anchor proves the signature existed by that block.

One key can make more than one valid signature over the same stamp id (Schnorr signatures use
randomness), and so more than one digest. Each is anchored separately; the fold uses the
earliest anchor per address.

## 9. Anchors

Each signature digest SHOULD be submitted to OpenTimestamps calendars as soon as the signature
exists. The proof is a bare OpenTimestamps timestamp rooted at the 32-byte digest (a detached
`.ots` file committing to the same digest is also read).

To find a signature's **anchor height**, a verifier:

1. walks the proof from the digest, applying its operations, and collects every Bitcoin
   attestation with the message it attests;
2. takes them lowest height first;
3. for each, fetches the 80-byte block header at that height from a header source, checks the
   header's proof of work (below), and accepts the first whose Merkle root (header bytes 36 to
   67) equals the attested message;
4. reports that block's height, or no anchor when none checks out.

**Proof of work.** Every header a verifier uses MUST carry real work (`powProblem` in
`anchors.ts`):

- It is exactly 80 bytes.
- Its target comes from the compact `bits` field (bytes 72 to 75, little-endian): exponent
  `bits >> 24`, mantissa `bits & 0x007fffff`; the target is `mantissa × 256^(exponent − 3)`, or
  for an exponent below 3, `mantissa / 256^(3 − exponent)` rounded down. A set sign bit
  (`0x00800000`) or a zero target is refused.
- The target MUST NOT be easier than difficulty 5 × 10^13 (`MIN_DIFFICULTY`): it MUST be at most
  `(0xffff << 208) / (5 × 10^13)`. Mainnet difficulty was about 1.27 × 10^14 at block 900,000, so
  the floor leaves room for a 60% fall while making one forged header cost about 40% of a real
  block's work.
- Its double SHA-256, read as a little-endian 256-bit number, MUST NOT exceed the target.

A header that fails any of these stops the check for that digest: the signature gets no anchor,
with a note naming the block and the problem.

The height a publisher claims (`claimed_height` in a bundle, `ots.block_height` in a stamp) MUST
NOT be trusted. A proof that does not parse, or that reaches no block yet, gives no anchor. A
header source that fails or refuses to answer gives no anchor, with a note saying why. Because
of the work check, a header source that lies has to mine a header to forge an anchor; it can
still withhold one. By default (`checkedHeaderSource`) headers come from two independent
explorers, mempool.space and blockstream.info, and both MUST return the same header
(`agreeingHeaders`): if either has no block at that height the answer is "not yet", and if they
differ the lookup fails rather than pick one. Headers are not checked against their neighbours or
the best chain. A verifier can remove the header sources from its trust entirely by reading
headers from its own node.

## 10. Bundles

A bundle is what a publisher serves for one venture.

```json
{
  "cohold_bundle": 1,
  "venture": "<formation id>",
  "written_at_height": 1111240,
  "records": [
    { "body": { "cohold": 1, "type": "formation", "...": "..." }, "stamps": [ { "v": 1, "kind": "stamp", "...": "..." } ] }
  ],
  "anchors": {
    "<signature digest>": { "proof": "<base64 OpenTimestamps proof>", "claimed_height": 900002 }
  }
}
```

| Field | Meaning |
|---|---|
| `cohold_bundle` | 1. |
| `venture` | The venture id. Informational: the verifier does not rely on it. |
| `written_at_height` | The tip the publisher saw. Informational. |
| `records` | Every record body as a JSON object, with the stamps collected on it. A witness's checkpoints travel here like any other record. |
| `anchors` | Signature digest to `{ proof, claimed_height }`. `claimed_height` may be `null` and is never trusted. |

**How a verifier checks a bundle** (`verifyBundle`):

1. If the bundle is not an object, or `cohold_bundle` is not 1, or `records` is not an array, it
   reports one problem and stops. A missing or non-object `anchors` is read as empty.
2. For each record, in order:
   1. Parse the body (section 6). If it fails, report "record N: ..." and skip the record.
   2. The parsed body MUST re-encode to the same canonical JSON as the body given. Otherwise,
      report "body has fields the parser dropped" (or the canonical JSON error) and skip it.
   3. Compute the id from the parsed body (section 4).
   4. Check each stamp (section 7). A failed stamp, or one whose check throws, is reported as a
      problem on that record and ignored; the record is kept.
   5. For each valid stamp, compute the digest (section 8). If `anchors` has a proof for it,
      check it (section 9) for an anchor height; otherwise the signature is unanchored. An anchor
      check that throws leaves the signature unanchored, with the error as its note.
   6. Keep, per signing address, the lowest anchor height found among its valid stamps, or
      unanchored if none has one.
3. Hand the fold every record that parsed, as (id, parsed body, address to anchor height or
   null), in bundle order. Records with no valid signature are passed on too; the fold decides
   what they are worth.

`verifyBundle` never throws on a bundle's content: whatever is wrong is a problem in its report.
A verifier SHOULD report every problem and SHOULD treat any problem as a failed verification
(the command-line verifier exits 1). The same record listed twice is passed on twice; the fold
merges the copies ([REGISTER.md](REGISTER.md) section 2).

After this, the verifier folds the records twice at the current tip: once confirmed (only
anchored signatures count) and once provisional (signatures still waiting for an anchor count,
dated by the height their record declares). See [REGISTER.md](REGISTER.md).

`protocol/vectors/venture.json` is a full bundle with real stamps and real OpenTimestamps proofs.
The proofs anchor to fixture block headers included in the file, so the vector can be checked
offline with the same proof walk a live verifier uses. The fixture headers carry no proof of work
(nobody can mine one at mainnet difficulty for a test vector), so check them for the Merkle root
only. A live verifier would rightly refuse them.
