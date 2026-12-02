# Settlement: turning a commitment into a paid investment

Research for Cohold Phase 2. Written 2026-12-01. Amounts are in sats.

Cohold never holds funds, keys or sats. This document asks how a public commitment to back a raise becomes a settled payment to the venture without Cohold taking custody. It prefers all-or-nothing: if the minimum is not reached, nobody pays.

Claims that come from my own reasoning rather than a source are marked "(inferred)".

---

## 1. Summary and recommendation

### Default for Phase 2: the locked assurance contract

1. Each backer moves the exact sats they commit into their own Taproot "lock" output.
2. Every way to spend a lock needs the backer's own key. No one else can move the sats alone.
3. When the lock is made, the backer's wallet signs one payment in advance. It uses `SIGHASH_ALL|SIGHASH_ANYONECANPAY`. That signature is only valid inside a single transaction whose only output pays the venture's treasury the full target.
4. In the same step the wallet pre-signs two refunds back to the backer. One can be completed by an independent cancellation agent. The other needs no one at all after a fixed block height `H`.
5. At the deadline, if the locks add up to the target, the venture adds its co-signature and broadcasts one transaction. If they do not, the refunds go out.

This gives real all-or-nothing, enforced by signatures, not by trust. The venture cannot take a partial raise. The agent cannot move sats anywhere except back to the backer. Cohold only coordinates and stores signed data that is safe to publish. It works on Bitcoin today: Taproot, tapscript, `OP_CHECKLOCKTIMEVERIFY`, PSBT.

### Fallback: the open assurance contract (Lighthouse style)

Same settlement transaction, same templates and same records. The difference is the input: the backer's coin stays in the backer's own wallet, unlocked. Use it when a lock is not allowed (counsel says no) or not possible (a backer's wallet cannot make one). The price: any backer can revoke for free at any moment until the settlement confirms, and one revocation stops the whole transaction until someone fills the gap. Both kinds of input can sit in the same settlement transaction, so the fallback can be offered per backer (inferred from the sighash rules in BIP-341).

### Not recommended for Phase 2

| Option | One-line reason |
|---|---|
| Pay on close, pledges as social bonds | No all-or-nothing. A shortfall after close needs the venture to refund by promise. |
| 2-of-3 escrow (backer, venture, agent) plus timelock refund, as first sketched | Venture plus agent can sweep any amount before `H`. All-or-nothing rests on the agent's honesty. The refined version of this idea is the default above. |
| Lightning hold invoices | HTLCs can be held for hours to days, with a protocol ceiling near 2,016 blocks. A raise lasts weeks. |
| DLC with a raise-success oracle | Adds a trusted oracle to get what the default gets from signatures alone. |
| Fedimint, Cashu, Liquid, Spark, Ark | A federation, mint or operator holds, can freeze or can lose the sats. Liquid had an unbacked peg-out in September 2026 and paused peg-outs. |
| Covenants (CTV, CSFS, OP_CAT, CCV, TEMPLATEHASH) | None is active. The CTV activation client shows near-zero miner signaling. Kept as a seam. |

### Verdict on the leading hypothesis

The hypothesis picks the right primitive and the wrong input. `ALL|ANYONECANPAY` committing to one fixed treasury output is the correct way to get all-or-nothing without custody. But an unlocked coin makes the commitment as weak as an OC Pledge bond: free to withdraw, easy to spend by accident, and impossible to make firm in the final 48 hours. Locking the coin first, with every spend path still needing the backer's key, keeps the primitive and fixes the weakness.

### Key numbers (worked example in section 6)

| Item | Value |
|---|---|
| Settlement input, script path (Phase 2) | 431 WU, 107.75 vB |
| Settlement input, MuSig2 key path (Phase 2.1) | 231 WU, 57.75 vB |
| Most backers in one settlement transaction (400,000 WU standard limit) | 927 script path, 1,730 key path |
| Most backers if the settlement is a TRUC (v3) transaction | 92 script path, 172 key path |
| 120-backer, 50,000,000-sat settlement | 12,984 vB, 60,000 sats fee at a 500-sat allowance each (4.6 sat/vB) |
| Cost to one backer on success | about 808 sats (funding tx at 2 sat/vB plus fee allowance) |
| Cost to one backer on failure | about 908 sats |

---

## 2. What is true on 2026-12-01

### No covenant opcode is active on mainnet

- The last consensus change was Taproot (November 2021). [AMINA][amina]
- CTV (BIP-119) and CSFS (BIP-348) are still "Draft" in the BIPs repository. [BIP-119][bip119] [BIP-348][bip348]
- A CTV activation client (independent of Bitcoin Core) set signaling from 2026-03-30 to 2027-03-30 at a 90% threshold. Signaling has been at or near zero through November 2026. Earliest activation would be around May 2027. [AMINA][amina] [hoge.gg][hoge] [bitcoin.com][btccom]
- OP_CAT (BIP-347) is "Complete" as a specification but has no activation parameters. [BIP-347][bip347] [AMINA][amina]
- OP_TEMPLATEHASH (BIP-446, assigned 2026-02-06) and OP_CHECKCONTRACTVERIFY (BIP-443) are drafts. [BIP-446][bip446] [BIP-443][bip443]
- BIP-110 (a temporary data-restriction soft fork shipped by Knots) failed to reach its threshold. Enforcing nodes split onto a minority chain in August 2026. [SimpleMining][bip110a] [Knowing Bitcoin][bip110b] [Tech Times][bip110c]. Lesson for Cohold: settle and issue only against the most-work chain as seen by Bitcoin Core.

### Relay policy in Bitcoin Core (latest releases 32.1, 31.3, 30.5)

| Rule | Status | Source |
|---|---|---|
| Max standard transaction weight | 400,000 WU (100,000 vB) | [policy.h][policyh] |
| Min relay and incremental relay feerate | 0.1 sat/vB since 30.0 | [30.0 notes][core30] |
| Legacy sigops per transaction | 2,500 since 30.0 (does not affect Taproot) | [30.0 notes][core30] |
| Full RBF | Default since 28.0; option removed in 29 | [28.0 notes][core28] [32.0 notes][core32] |
| TRUC (v3) transactions | Standard since 28.0. Parent at most 10,000 vB, child at most 1,000 vB, one unconfirmed parent and one child. A TRUC parent may pay zero fee inside a package. | [28.0 notes][core28] [truc_policy.h][truch] [Bitcoin Wiki][trucwiki] |
| One-parent-one-child (1p1c) package relay | Since 28.0 for parents below the mempool minimum. Since 31.0 also for non-TRUC parents paying below min relay, including zero fee. Other parents of the child must already be in the mempool. | [28.0 notes][core28] [31.0 notes][core31] |
| Pay-to-anchor (P2A) outputs | Standard since 28.0 | [28.0 notes][core28] |
| Ephemeral dust | Since 29.0: one dust output allowed if the transaction pays zero fee and a child spends it in the same package | [29.0 notes][core29] [Optech][optech-ed] |
| Cluster mempool | Since 31.0. Clusters at most 64 transactions and 101 kvB. CPFP carve-out removed. A replacement must strictly improve the mempool's feerate diagram. | [31.0 notes][core31] [policy.h][policyh] |
| PSBT version 2 | `createpsbt` and friends default to PSBTv2 since 32.0 (October 2026) | [32.0 notes][core32] |
| Private broadcast over Tor or I2P | `-privatebroadcast` since 31.0 | [31.0 notes][core31] |

Full BIP-331 package relay is not deployed. Relay of packages is the opportunistic 1p1c kind. [31.0 notes][core31] Nodes running Knots or older Core versions may not relay zero-fee parents (inferred).

### Fee market

Fees were near 1 sat/vB for all priorities in late November 2026, with a monthly median feerate around 1 sat/vB. [cryptoticker][fees1] [TokenPost][fees2] Fees can spike. The design must survive 50 sat/vB or more.

### JS/TS tooling

| Library | State on 2026-12-01 |
|---|---|
| `@scure/btc-signer` 2.4.1 (2026-08-29) | Taproot script trees, all sighash types, PSBTv0 and PSBTv2, BIP-327 MuSig2, P2A. Self-audited at 2.2.0 in April 2026; cure53 audit in 2023. MuSig2 not yet audited. [README][scure] [npm][scure-npm] |
| `bitcoinjs-lib` 7.0.5 (2026-10-26) | Taproot key and script path. PSBT through the `bip174` package, which is PSBTv0 (inferred from its dependency list). [npm][bjs-npm] [README][bjs] |
| BDK in the browser: `@bitcoindevkit/bdk-wallet-web` 0.4.0 (2026-10-29) | Pre-1.0. Esplora only in the browser. 0.4.0 added caller-chosen spending conditions for descriptor branches. [repo][bdkwasm] |
| Bitcoin Core | Miniscript inside Taproot descriptors since 26.0, which lets a backer recover a lock without Cohold. `walletprocesspsbt` signs `ALL\|ANYONECANPAY`. [26.0 notes][core26] [RPC docs][wpp] |

---

## 3. Comparison of options

Who can steal means move the sats somewhere the backer did not agree to. Who can freeze means stop the backer from getting the sats back for a while.

### 3.1 Trust and guarantees

| Option | Who can steal | Who can freeze | All-or-nothing | Refund guarantee |
|---|---|---|---|---|
| (a) Pay on close | The venture, after payment, if the raise then falls short | Nobody before payment | No | Venture's promise only |
| (b) Open assurance contract | Nobody | Nobody. The coin never leaves the backer until settlement. | Yes, by signatures, within one transaction | Not needed. Nothing moves unless the target is met. |
| (c) 2-of-3 (backer, venture, agent) plus CLTV refund | Venture and agent together, any amount, any time before `H` | Venture and agent, until `H` | Only by agent policy | Backer alone after `H` |
| (c2) **Locked assurance contract (default)** | Nobody. Every path needs the backer's key, and the only pre-signed transfer pays the treasury the full target in one transaction. | Venture and agent can delay a refund until `H`, at most. | Yes, by signatures, within one transaction | Pre-signed. Agent can push it any time. Anyone can push it after `H`. |
| (d) Lightning hold invoices | The venture, which holds the preimages and can settle a partial raise (inferred) | HTLCs lock liquidity until settle, cancel or expiry | Venture policy only | Automatic on cancel or expiry |
| (e) DLC with oracle | Oracle colluding with the venture | Until the refund timelock | Oracle attestation; not atomic across backers (inferred) | Refund transaction after timeout |
| (f1) Fedimint, Cashu | Federation threshold, or the mint | Same | Operator logic | Operator honesty |
| (f2) Ark (Arkade, Second's Bark) | Operator cannot take live VTXOs directly; can claim expired ones | Operator downtime halts transfers | Not native | Unilateral exit, costly |
| (f3) Liquid | 11-of-15 federation. Unbacked peg-out of about 399.6 billion sats in September 2026; peg-outs paused in October 2026. | Federation | Possible with Elements introspection opcodes, but in L-BTC | Federation honesty |
| (f4) Spark | Operators together with a prior owner (statechain model) | Operator liveness | Not native | Unilateral exit, costly in practice |
| (g) Covenants | Nobody (by design) | Nobody (by design) | Yes, without pre-signing | By script |

### 3.2 Practicality

| Option | Newcomer UX | On-chain cost per backer (success) | Max backers | JS/TS tooling | Regulatory note |
|---|---|---|---|---|---|
| (a) Pay on close | Easiest. Any wallet or exchange can send. | One payment, about 110 to 154 vB | Unlimited | Trivial | Money goes straight to the issuer. Conflicts with Reg CF Rule 303(e) and with any all-or-none claim under Rule 10b-9 unless refunds are assured (inferred). |
| (b) Open assurance contract | Needs a wallet that makes an exact "stub" coin and signs `ALL\|ANYONECANPAY`. Few consumer wallets expose this (inferred). Fine with a Cohold browser wallet. | Stub tx 154 vB plus 57.75 vB in settlement | 1,730 per tx (key path); 172 if TRUC | scure (PSBTv2), bitcoinjs (PSBTv0), Core RPC | Investor keeps the sats until close. Still no qualified third party. Revocation in the final 48 hours cannot be prevented. |
| (c) 2-of-3 plus CLTV | Any wallet can fund. Refund needs a script-aware wallet. | Funding 154 vB plus about 108 vB in settlement; refund about 146 vB on failure | 927 per tx | scure, bitcoinjs, Core miniscript | Closest in shape to an escrow agent. The agent, with the venture, controls the sats: likely custody and money transmission questions for the agent (inferred). |
| (c2) **Locked assurance contract** | Browser wallet does it in one confirmation. External funding also possible. | Funding 154 vB plus 107.75 vB in settlement (57.75 vB with MuSig2 later); refund 146 to 170 vB on failure | 927 per tx (script path), 1,730 (MuSig2 key path) | scure 2.4.1; Core 26+ for independent recovery | No one but the investor can move the sats. The agent only cancels. Whether this satisfies, conflicts with or needs relief from Reg CF Rule 303(e) is an open legal question. |
| (d) Lightning hold invoices | Needs a Lightning wallet with inbound and outbound liquidity. Many are custodial. | Routing fees, plus channel opens | Bounded by HTLC slots and liquidity (inferred) | Needs a Lightning node; not browser-native | Weeks-long holds are not workable. Only a short final payment window. |
| (e) DLC | Interactive setup per backer | Similar to (c) | Per-backer contracts | Rust (dlcdevkit), niche TS (dlc-btc-lib) | Adds an oracle as a new trusted party |
| (f1) Fedimint, Cashu | Very easy | Tiny | Unlimited | Mature-ish SDKs | Custodial. Breaks "Cohold-free custody" by putting a custodian in the path. |
| (f2) Ark | Good wallets; VTXOs expire (14 to 30 days) and need refresh | Low | Large | Young TS SDKs; Bark on mainnet since June 2026 | Operator role unsettled |
| (f3) Liquid | Liquid wallet, peg friction | Low | Large | Elements tooling | L-BTC is not BTC; federation custody |
| (f4) Spark | Easy | Low | Large | SDKs exist | Operator trust; exit costs about 9% in one documented case |
| (g) Covenants | Same as (c2), with fewer signatures | Similar or lower | Similar | None until activation | Not available |

Sources for this table: Lightning [Optech CLTV delta][optech-cltv], [Lightning Labs timelocks][ll-timelocks], [hold invoice glossary][holdinv]. Ark [Bitcoin Manual on Bark][bark], [Ark paper][arkpaper], [Ark explainer][arkspark]. Spark [trust model][sparktrust], [Spark FAQ][sparkfaq], [exit case study][sparkexit]. Liquid [Blockstream multisig FAQ][liquidfaq], [crypto.news on the exploit][liquidhack], [Elements tapscript opcodes][elements]. DLC [DLC implementations compared][dlc]. Fedimint and Cashu [fedimint.org][fedimint], [cashu.space][cashu]. Covenants [BIP-119][bip119], [BIP-443][bip443], [BIP-446][bip446].

### 3.3 Why (c2) beats (c)

The 2-of-3 idea works today. But its "venture plus agent" path can move any amount at any time before `H`. All-or-nothing then depends on the agent refusing to sign a partial sweep. That makes the agent a custodian in practice (inferred).

(c2) removes that path. Every leaf includes the backer's key. The backer's only pre-signed transfer is the all-or-nothing settlement. The agent keeps the one job it is needed for: honoring cancellations on time. FinCEN's 2019 guidance treats a provider that only adds a second authorization key, while the owner keeps control, as not a money transmitter. [FinCEN FIN-2019-G001][fincen] [Jones Day summary][jonesday] [The Block][theblock]. (c2) sits closer to that pattern than (c) does (inferred, needs counsel).

---

## 4. Testing the Lighthouse hypothesis

### What holds

1. `SIGHASH_ALL|SIGHASH_ANYONECANPAY` is the right primitive. Under BIP-341 the signature commits to this input's outpoint, amount, scriptPubKey and nSequence, to nVersion and nLockTime, and to all outputs. It does not commit to other inputs. [BIP-341][bip341] So inputs can be added later, and the sats can only reach the one fixed treasury output, and only if the inputs cover it.
2. A pledge on its own is invalid because the output exceeds the input. That is what made it safe to hand pledges to the entrepreneur. [Bitcoin Wiki: Contract][wiki-contract]
3. PSBTv2 has an explicit "Inputs Modifiable" flag. A signer using `ANYONECANPAY` leaves it set; a signer using `ALL` clears "Outputs Modifiable". [BIP-370][bip370] Bitcoin Core 32.0 defaults to PSBTv2. [32.0 notes][core32]
4. It fits standardness: up to 1,730 key-path backers per transaction.

### What breaks

1. **Revocation is free until broadcast.** Lighthouse revoked a pledge by spending its stub. [PledgingWallet.java][lh-wallet] Any of 120 backers can kill the transaction. At that scale it is likely that some wallet spends a pledged coin during ordinary coin selection (inferred). After broadcast, full RBF lets a backer replace the settlement, but only by paying more total fee than the whole settlement (inferred from the RBF rules).
2. **Exact coins need a prep transaction.** Lighthouse built a "dependency" transaction to make a "stub" output of exactly the pledge size. [PledgingWallet.java][lh-wallet]
3. **Fees were never solved.** Lighthouse's `completeContract` required pledges to equal the goal exactly and added no fee. [Project.java][lh-project] That relied on free relay in 2014. Today the options are a fee allowance in each input, CPFP from the treasury output, or a zero-fee TRUC transaction (at most 172 key-path inputs).
4. **A range needs more than one signature.** A fixed output means a fixed target. `SIGHASH_SINGLE` tricks let a backer bind their input to their own change output, but then nothing binds the treasury output. That breaks all-or-nothing (inferred).
5. **Reg CF cancellation rules cut both ways.** Investors may cancel until 48 hours before the deadline and not after. [17 CFR 227.304][cfr304] An unlocked coin cannot be made firm for those final 48 hours.
6. **Wallet support is thin.** Bitcoin Core can sign `ALL|ANYONECANPAY` by RPC. [RPC docs][wpp] Most consumer wallets do not expose the choice (inferred).

The fix: lock the coin first, keep `ALL|ANYONECANPAY` for the settlement, and pre-sign refunds. That is the default design.

---

## 5. The default design: locked assurance contract

### 5.1 Parties and keys

| Key | Held by | What it can do |
|---|---|---|
| `B` (fresh per lock) | The backer's wallet. For newcomers, a browser wallet derived from a passkey. | Required by every spend of the lock. |
| `V` (per raise) | The venture: a single "settlement key", separate from the treasury keys | Co-signs the settlement at close. Co-signs cooperative refunds. Alone it can do nothing. A stolen `V` can only complete the all-or-nothing settlement. |
| `A` (per raise) | An independent cancellation agent. Not Cohold. Not the venture. | Co-signs cancellations before the cutoff and refunds after failure. Can only send sats back to the backer. |
| Treasury | The venture's charter multisig | Receives the raise. Can CPFP the settlement. |
| Cohold | No key | Coordinates, verifies and stores signed data. |

### 5.2 Raise parameters (the template)

Published by the venture in a signed "raise terms" record before the first lock:

- Treasury scriptPubKey.
- Ladder of settlement levels `L_1 = minimum` up to `L_K = cap`. For a fixed target, `K = 1`.
- Deadline height `D`. Cancellation cutoff `C = D - 288` (about 48 hours). Refund height `H = D + 576` (about 4 days).
- Fee allowance `f` per lock (default 500 sats) and refund fee `r` (default 600 sats).
- `V` and `A` public keys and the agent's written policy.
- Lock descriptor template and the settlement transaction templates (below).

### 5.3 The lock output

Miniscript descriptor (comments added for reading; strip them before use):

```
tr(NUMS, {
  and_v(v:pk(V), pk(B)),                     # L1 settle or cooperative refund (depth 1)
  { and_v(v:pk(A), pk(B)),                   # L2 cancellation via agent (depth 2)
    and_v(v:after(H), pk(B)) }               # L3 backer alone after height H (depth 2)
})
```

- `NUMS` is the BIP-341 unspendable point, optionally tweaked per lock for privacy. The key path is disabled because a key path of `B` alone would let the backer leave early. [BIP-341][bip341]
- L1 compiles to `<V> OP_CHECKSIGVERIFY <B> OP_CHECKSIG`. L3 compiles to `<H> OP_CHECKLOCKTIMEVERIFY OP_VERIFY <B> OP_CHECKSIG`.
- No `OP_IF` and shallow control blocks. Plain, standard tapscript.
- Bitcoin Core 26+ can import this descriptor, so a backer can recover without Cohold. [26.0 notes][core26]

### 5.4 What the backer's wallet signs at lock time

All signatures are made before the funding transaction is broadcast. There is never a moment when the sats are locked without a pre-signed way back (inferred design rule).

| Signature | Leaf | Sighash | Transaction it is valid in |
|---|---|---|---|
| `S_k`, one per ladder level | L1 | `ALL\|ANYONECANPAY` (0x81) | Version 2, nLockTime `D`, this input with nSequence `0xFFFFFFFD`, exactly one output: treasury, `L_k` sats |
| `R_A` | L2 | `SINGLE\|ANYONECANPAY` (0x83) | Output at the same index pays the backer's refund address `lock - r` sats |
| `R_H` | L3 | `SINGLE\|ANYONECANPAY` (0x83) | nLockTime `H`, nSequence `0xFFFFFFFE`, same refund output |

Why these sighash types:

- `S_k` binds the sats to the full target in one transaction. Other locks can be added. Nothing else can be paid.
- `R_A` and `R_H` bind only the backer's refund output. Anyone can add an input to raise the fee, and many refunds can be batched with matching input and output indexes. The unassigned `r` sats are the most anyone assembling the refund could take (inferred from BIP-341 `SINGLE` semantics). BIP-342 allows 0x81 and 0x83 in tapscript. [BIP-342][bip342]

After this step the backer's key is no longer needed for any outcome. Settlement and refunds are already authorized.

### 5.5 Steps and the records each produces

| # | Step | Who acts | On-chain effect | Record produced |
|---|---|---|---|---|
| 0 | Publish raise terms | Venture (signs), agent (accepts policy), Cohold (publishes) | None | **Raise terms**: all parameters in 5.2, signed by the charter key; hash published |
| 1 | Intent (optional) | Backer | None | **OC Pledge** ("I will lock X sats in raise R by height C"), bonded by an OC Attest proof if the backer already holds coins. Resolvable with `chain_state` as `address(<lock address>).balance >= X`. [OC Pledge][ocpledge] [grammar][ocgrammar] |
| 2 | Eligibility | Backer, portal's KYC process | None | **Eligibility attestation**: identity checked, investment limit, sanctions screen. Private; hash referenced. Must exist before step 3. |
| 3 | Lock | Backer's wallet | Funding transaction creates the lock output, exact amount `p + f` | **Lock record**: descriptor, address, outpoint, amount, confirmation height |
| 3b | Pre-sign | Backer's wallet; Cohold verifies | None | **Signed-input bundle**: one PSBT per ladder level carrying `S_k`, plus `R_A` and `R_H` PSBTs. Cohold checks sighash type, leaf, outputs, nLockTime and nSequence against the raise terms before showing "committed". Copies go to the backer, venture and agent. |
| 4 | Cancellation (before `C`) | Backer asks; agent co-signs `R_A` | Refund transaction | **Cancellation record**: refund txid |
| 4b | Material change | Venture discloses | Possibly refunds | Backer re-signs a new bundle within 5 business days, or the agent pushes `R_A`. [17 CFR 227.304][cfr304] |
| 5 | Close at `D` | Cohold computes; venture reviews | None | **Close record**: chosen level `L_k`, included lock outpoints, excluded ones, totals. Any non-lock input in the settlement is flagged publicly. |
| 6 | Settle | Venture signs each L1 input with `SIGHASH_DEFAULT` and broadcasts | Settlement transaction, mined at height `D+1` or later | **Settlement record**: raw transaction and txid. Excluded locks get `R_A` refunds. |
| 7 | Fee top-up (if needed) | Treasury signers | CPFP child spending the treasury output | **Fee record**: child txid, package feerate |
| 8 | Confirm and issue | Venture (charter) | 6 confirmations | **Issuance record**: per included lock, commitment ID, lock outpoint, sats, shares issued. OC Pledges resolve "kept". |
| 9 | Failure | Agent pushes `R_A` at `D`; anyone pushes `R_H` after `H` | Refund transactions | **Refund records**: txids |

Rule for steps 5 to 9: if the settlement has not confirmed by `H - 36`, stop trying and refund. If any lock is refunded, the settlement becomes invalid as a whole. All-or-nothing still holds (inferred).

### 5.6 Fees

- **Backers** pay their own funding transaction fee, plus a fixed allowance `f` inside each lock. The settlement fee is the sum of allowances: `fee = sum(locks) - L_k`. With `f = 500` and 107.75 vB per input, that is about 4.6 sat/vB.
- **The venture** tops up by CPFP: a child spends the treasury output and pays the difference. Under 1p1c this relays even when the parent is below the mempool floor. [31.0 notes][core31] A 2-of-3 treasury child is about 163 vB (inferred, computed).
- **Refunds** pay `r` out of the lock. Anyone can add a fee input because of `SINGLE|ANYONECANPAY`.
- **Not used by default:**
  - TRUC (v3) zero-fee settlement. Script-path inputs cap a 10,000 vB TRUC parent at 92 backers. It becomes attractive with MuSig2 key-path inputs (172 backers).
  - A P2A anchor output. It must be in the outputs every backer signs. The treasury output already serves as a keyed anchor.
  - A venture fee input. Possible only if it is exactly the fee, because no change output can be added to signed outputs.

### 5.7 Minimum and maximum: the ladder

A fixed output means a fixed amount. To support a range:

- **Ladder (default).** Levels from the minimum to the cap in steps, for example 50,000,000 to 60,000,000 in steps of 2,000,000. Each backer's wallet signs one `S_k` per level. Keep `K` at 16 or fewer. Signing is instant in a software wallet but would mean `K` approvals on a hardware wallet (inferred).
- **Exactness.** During the raise Cohold never offers a lock larger than the room left under the cap. At close it picks the highest level that an exact subset of locks reaches, preferring the earliest locks. A simple dynamic program does this. With pledges in 10,000-sat units and dozens of locks, an exact subset almost always exists (inferred). Locks left out are refunded through `R_A`.
- **Overpayment.** A lock up to 1,000 sats above the expected amount is accepted; the excess becomes fee. Anything else is refunded and the backer locks again.
- **Rejected alternatives:** `SINGLE|ANYONECANPAY` for the settlement (no binding to the treasury output), and a venture "plug" input to fill a gap (it is self-funding, and is visible on-chain as a non-lock input).

### 5.8 Limits and scaling

- All-or-nothing holds only inside one transaction. The minimum must therefore fit in one settlement: 927 locks with script-path inputs, 1,730 with MuSig2 key-path inputs.
- Splitting the minimum across two transactions breaks atomicity: one could confirm while the other fails. There is no way to bind two transactions together without covenants (inferred).
- Above the minimum, more backers can settle in **chained top-up tranches**. Tranche `j` spends the previous treasury output and pays a cumulative amount `M + T_1 + ... + T_j`. Each tranche's backers sign for that cumulative output. Their sats then move only if the treasury already holds the earlier total (inferred). The venture's treasury keys sign each link.
- **MuSig2 key path (Phase 2.1).** Replace L1 with a key path `MuSig2(B, V)`. The backer and venture sign the `ALL|ANYONECANPAY` message together at lock time. That halves settlement size and hides the script. It needs the venture online at lock time and an audited MuSig2 implementation. scure's MuSig2 is not audited yet. [scure README][scure] [BIP-327][bip327] [BIP-373][bip373]

### 5.9 PSBT handling

- One settlement PSBTv2 per ladder level. Global: version 2, fallback locktime `D`, `PSBT_GLOBAL_TX_MODIFIABLE` with Inputs Modifiable set and Outputs Modifiable clear, one output. [BIP-370][bip370]
- Per lock input: previous txid, output index, sequence `0xFFFFFFFD`, required height locktime `D`, witness UTXO, tap leaf script with control block, tap internal key, tap merkle root, sighash type 0x81, and the backer's tap script signature. [BIP-174][bip174] [BIP-370][bip370]
- The nLockTime must stay exactly `D`. A constructor that adds an input with a higher required locktime would change it and void every signature (inferred from BIP-370 locktime rules).
- For PSBTv0 tools (bitcoinjs-lib), build a fresh unsigned transaction at close and copy each backer's partial signature in. `ANYONECANPAY` signatures survive this.
- When a wallet signs any third-party PSBT, use strict prevout checks. scure offers `strictPrevoutValidation`. [scure README][scure]

### 5.10 Pre-signed data is safe to publish

`S_k` can only pay the treasury the full target. `R_A` and `R_H` can only pay the backer. So the bundles can be copied to the backer, the venture and the agent, and even published, without risk to funds (inferred). If Cohold disappears, the raise can still settle or refund. Publishing reveals amounts and refund addresses, so store bundles privately and publish only their hashes.

---

## 6. Worked example: 50,000,000 sats, 120 backers

Heights are illustrative. The chain tip on 2026-12-01 is near 978,000 (inferred from the BIP-110 dates).

### Parameters

| Parameter | Value |
|---|---|
| Target (minimum = cap for this example) | 50,000,000 |
| Open | height 978,000 |
| Deadline `D` | 982,320 (about 30 days) |
| Cancellation cutoff `C` | 982,032 |
| Refund height `H` | 982,896 |
| Fee allowance `f` | 500 per lock |
| Refund fee `r` | 600 per lock |
| Treasury | the venture's 2-of-3 Taproot multisig |

### Backers

| Group | Count | Pledge each | Subtotal |
|---|---|---|---|
| A | 60 | 200,000 | 12,000,000 |
| B | 40 | 500,000 | 20,000,000 |
| C | 5 | 600,000 | 3,000,000 |
| D | 15 | 1,000,000 | 15,000,000 |
| Total | 120 | | 50,000,000 |

### Backer #1, a newcomer

1. Signs in with email, creates a passkey wallet (section 7).
2. Passes eligibility.
3. Buys sats from a third-party on-ramp into the wallet: one coin of 210,000.
4. Commits 200,000. The lock amount is 200,500.
5. The wallet builds the funding transaction: one input, two outputs (lock 200,500 and change). Size 154 vB. At 2 sat/vB the fee is 308, so change is 9,192.
6. Before broadcasting, the wallet signs:
   - `S_1`: L1, 0x81, version 2, nLockTime 982,320, one output of 50,000,000 to the treasury.
   - `R_A`: L2, 0x83, refund of 199,900 to the wallet.
   - `R_H`: L3, 0x83, nLockTime 982,896, refund of 199,900.
7. Cohold verifies the bundle, shows "committed", and the wallet broadcasts the funding transaction.

### Settlement

- At height 982,320 the 120 locks hold exactly 50,060,000 (pledges plus allowances).
- Settlement: 120 inputs, one output of 50,000,000. Weight 51,934 WU, 12,984 vB. Fee 60,000, about 4.6 sat/vB. At late-2026 fees this confirms in the next block (inferred).
- If the mempool floor were 10 sat/vB, the treasury would CPFP with a 163 vB child paying 71,470 sats. That is 0.14% of the raise, paid from proceeds.
- After 6 confirmations the venture issues shares. At an illustrative 1,000 sats per share, that is 50,000 shares. Backer #1 receives 200.

### Costs

| Case | Backer with 200,000 | Backer with 1,000,000 |
|---|---|---|
| Success | 808 sats (0.40%) | 808 sats (0.08%) |
| Failure or cancellation | 908 sats | 908 sats |

For comparison, the open assurance fallback with key-path inputs gives a 6,984 vB settlement for the same 120 backers. Each backer still pays the 154 vB stub transaction.

### Events

- **Cancellation.** Backer #57 (500,000) cancels at height 980,500, before `C`. The agent co-signs `R_A`. A 170 vB refund pays 499,900. Cohold offers the freed 500,000 to the waitlist at the exact amount.
- **Late cancellation.** Backer #88 asks at height 982,100, after `C`. The agent refuses. The lock stays in.
- **Failure.** Suppose only 41,300,000 is locked at `D`. No settlement is possible. The agent pushes all `R_A` refunds at once. Batched 40 to a transaction, each refund costs about 159 vB. If the agent is gone, anyone can push `R_H` after height 982,896.

### Ladder variant

- Minimum 50,000,000, cap 60,000,000, step 2,000,000. That is 6 levels, so each wallet makes 8 signatures.
- At `D`, 140 locks hold 55,340,000 of pledges.
- The highest level with an exact subset is 54,000,000: say 137 locks. Three locks (1,000,000, 200,000 and 140,000) are refunded.
- Settlement: 137 inputs, 59,261 WU, 14,816 vB, fee 68,500 (4.6 sat/vB).

---

## 7. A newcomer with only an email

1. **Account.** Email sign-in gives identity, not a wallet.
2. **Wallet.** The browser creates a passkey with the WebAuthn PRF extension. The wallet seed is derived from the PRF output with HKDF and a fixed salt. Synced passkeys give the same seed on the user's other devices, so Cohold stores nothing (inferred; test per platform). The user must also save the seed as 12 words, or add a second passkey under a wrapped-seed scheme.
3. **Support.** PRF works with platform passkeys in Safari 18+ (iCloud Keychain), Chrome 116+, Android with Google Password Manager, and Windows Hello since early 2026. Firefox 135+ supports it; Firefox on Android is unreliable. iOS 18.0 to 18.3 had a data-loss bug. A WebAuthn spec co-editor warns that a lost authenticator means lost data, so a backup is mandatory. [Corbado][prf1] [Yubico][prf2] [Lilting][prf3]
4. **Eligibility.** KYC and investment limits before any lock is offered.
5. **Getting sats.** A third-party on-ramp or an exchange withdrawal pays to the wallet's own address. Cohold never touches the sats.
6. **Commit.** One "Confirm" with the passkey. The wallet builds the exact lock, pre-signs the bundle, uploads it, then broadcasts.
7. **Outcome.** On success, shares appear in the account. On failure or cancellation, the refund lands back in the wallet without the user doing anything.
8. **Exit.** The user can send sats from the wallet to any other wallet at any time.

A backer can also fund a lock straight from an exchange. In that case the wallet signs the bundle after it sees the funding output. Until then the lock does not count as a commitment.

Risks of a browser wallet: the code Cohold serves holds the key in practice. Use a separate wallet origin, a strict CSP, subresource integrity, open source and reproducible builds. A malicious build could not move a lock before `H` without `V` or `A`, but it could race the refund after `H` (inferred).

---

## 8. Risks

| Risk | Effect in the default design | Mitigation |
|---|---|---|
| Backer double-spends at the last moment | Not possible before `H` without the agent | Agent refuses after `C` |
| Agent colludes with a backer to cancel late | Settlement invalid if it confirms first; raise needs a refill | Agent contract and reputation; settle right after `D` |
| Venture never settles | Backers wait for refunds | Agent refunds at `D`; anyone after `H` |
| Fee spike near `D` | Settlement slow | Treasury CPFP; 1p1c relay; stop at `H - 36` |
| Settlement not mined by `H` | Refunds race the settlement | Refund all; atomicity means nobody pays a partial raise |
| Pinning | Backers cannot conflict before `H`; treasury child is keyed | Cluster mempool RBF rules [31.0 notes][core31] |
| Stale coins | A lock cannot go stale; an open-assurance stub can | Check every stub at close; fallback only |
| Venture self-funds the minimum through friends or sybils | Minimum looks met | KYC, related-party disclosure, public close record |
| Backer loses the passkey | Pre-signed refunds still pay the refund address, which the backer may not reach | Mandatory seed backup; optional external refund address |
| Backer's key stolen | Thief can race the refund after `H` | Agent pushes `R_A` at `D` on failure |
| Privacy | The settlement links all locks; funding transactions link lock to wallet; the shared `V` key marks one raise (inferred) | Fresh `B` per lock, per-raise `V`, MuSig2 later, private broadcast, cap table off-chain |
| Ineligible or sanctioned funds | Would reach the venture | Gate before locking; exclude at close and refund |
| Reorg or chain split | Shares issued against a dropped transaction | Issue after 6 confirmations on the most-work chain |
| Browser code compromise | Key exposure | See section 7 |
| Unaudited MuSig2 | Key-path variant risk | Script path in Phase 2; key path after audit |
| Regulatory mismatch | The design may not fit Reg CF Rule 303(e) as written | Section 10 |

### What a commitment proves before settlement

| Record | Proves | Does not prove |
|---|---|---|
| OC Pledge with Attest bond | A signed promise; the address held unspent coins of a minimum amount and age when checked | That the coins will still be there; payment [OC Pledge][ocpledge] |
| Open assurance signed input | The backer authorized a transfer valid only inside an all-or-nothing transaction; the coin existed when checked | That the coin will be unspent at close |
| Lock plus signed-input bundle | The sats are on-chain, frozen until `H` except through co-signed paths; settlement and refund are already authorized | Eligibility (off-chain); that the venture will settle |

Note: the OC Pledge `chain_state` grammar has no "outpoint spent by" or "output paid" query today. [grammar][ocgrammar] Adding one would let a pledge resolve "kept" when the lock is spent by the settlement.

---

## 9. The fallback: open assurance contract

Use it when counsel rules out locks, or for a backer whose wallet cannot make one.

1. Raise terms as in 5.2. No agent is needed.
2. The backer's wallet makes a stub coin of exactly `p + f` (Lighthouse's dependency transaction). [PledgingWallet.java][lh-wallet] A Cohold wallet freezes the stub so its own coin selection never spends it.
3. The wallet signs `S_k` per level with `ALL|ANYONECANPAY` on a Taproot key-path spend (57.75 vB).
4. Records: raise terms, eligibility, **stub record** (outpoint), **signed-input bundle**.
5. At close, Cohold checks every stub is unspent, picks the level and the exact subset, and anyone can combine and broadcast. No venture signature is needed.
6. Any spend of a stub before settlement is a public revocation. It can resolve an OC Pledge as broken.
7. Settlement, CPFP, confirmation and issuance as in the default.

Locked and open inputs can be mixed in one settlement, because each signature covers only its own input.

If even this is not possible, pay on close (a) is the last resort. In that case the raise must not be described as all-or-nothing.

---

## 10. The covenant seam

- Version the lock descriptor (`cohold-lock-v1`) and keep the raise terms as data, not code.
- CTV commits to the number of inputs and to the input's own index. [BIP-119][bip119] TEMPLATEHASH reuses the BIP-341 sequences hash, which also fixes the input count (inferred). [BIP-446][bip446] Both fit fixed slots, not an open raise (inferred).
- CCV lets many inputs add their amounts into one output without pre-signing. [BIP-443][bip443] A minimum still needs an opcode that reads an output's amount, as Elements has. [Elements][elements] With that, a lock leaf could say "pay the treasury at least the minimum" and drop the ladder, the exact amounts and the venture's co-signature (inferred).
- When one activates, add a covenant leaf to `cohold-lock-v2`. The records stay the same: the signed-input bundle becomes a leaf reference; settlement, issuance and refunds do not change.

---

## 11. Open questions for counsel

1. Which exemption applies: Reg CF, Reg D 506(c), Reg A, or a non-US regime? The escrow rules follow from this. The SEC's proposed "Regulation Crypto Assets" (August 2026) covers crypto-asset offerings, not equity paid in bitcoin, and creates no intermediary exemption. [Federal Register][regcrypto] [White & Case][whitecase]
2. Reg CF Rule 303(e) requires investors to send money to a qualified third party (a broker-dealer, bank or credit union) that holds it and later transmits or returns it. [17 CFR 227.303][cfr303] Does a lock that only the investor's key can unlock, with an independent cancellation agent, satisfy, conflict with, or need relief from this rule?
3. If a qualified third party is required, can a bank or broker-dealer act as the agent `A`? Does holding a co-signing key count as "holding the funds"?
4. Is bitcoin acceptable "money or other consideration" in the chosen exemption? How are investment limits measured when the price is in sats?
5. Does the agent's cutoff `C` satisfy the right to cancel until 48 hours before the deadline? Is the 48-hour lock-in enforceable this way? [17 CFR 227.304][cfr304]
6. Is a refund pushed by the agent at `D`, with a backstop at `H` (about 4 days), "prompt" under Rule 10b-9 and within the five business days of Rule 227.304(d)? [17 CFR 240.10b-9][cfr10b9]
7. If a broker-dealer takes part, Rule 15c2-4 requires a separate bank account or bank escrow for contingent offerings. [17 CFR 240.15c2-4][cfr15c24] Is there any route for a script lock?
8. Do the venture's settlement key or the agent's key make either of them a custodian or money transmitter, federally or under state law? FinCEN's 2019 multisig guidance is the starting point. [FinCEN][fincen]
9. Does Cohold become a wallet provider, a broker, or a handler of investor funds by serving the wallet code, assembling transactions and choosing which locks are included?
10. Who must screen funding sources for sanctions? How does the Travel Rule apply to exchange withdrawals into a lock address?
11. What must be disclosed about the ladder, the choice of level, exclusions and their order?
12. Do locks from related parties count toward the minimum?
13. When is the sale complete: at broadcast, at first confirmation, or at six?
14. Unclaimed refunds after `H`: are there escheat duties?
15. Is a passkey-derived browser wallet "self-hosted" if Cohold serves its code? Is a ciphertext of a seed that Cohold cannot decrypt a "key held by Cohold"?
16. For the fallback: is a revocable signed input an "investment commitment"? What if a backer revokes after the cutoff?

---

## 12. Sources

Protocol and BIPs
- bip341: <https://github.com/bitcoin/bips/blob/master/bip-0341.mediawiki>
- bip342: <https://github.com/bitcoin/bips/blob/master/bip-0342.mediawiki>
- bip174: <https://github.com/bitcoin/bips/blob/master/bip-0174.mediawiki>
- bip370: <https://github.com/bitcoin/bips/blob/master/bip-0370.mediawiki>
- bip327: <https://github.com/bitcoin/bips/blob/master/bip-0327.mediawiki>
- bip373: <https://github.com/bitcoin/bips/blob/master/bip-0373.mediawiki>
- bip119: <https://github.com/bitcoin/bips/blob/master/bip-0119.mediawiki>
- bip347: <https://github.com/bitcoin/bips/blob/master/bip-0347.mediawiki>
- bip348: <https://github.com/bitcoin/bips/blob/master/bip-0348.md>
- bip443: <https://github.com/bitcoin/bips/blob/master/bip-0443.mediawiki>
- bip446: <https://github.com/bitcoin/bips/blob/master/bip-0446.md>
- wiki-contract: <https://en.bitcoin.it/wiki/Contract>
- trucwiki: <https://en.bitcoin.it/wiki/TRUC>

Lighthouse
- lh-wallet: <https://github.com/vinumeris/lighthouse/blob/master/common/src/main/java/lighthouse/wallet/PledgingWallet.java>
- lh-project: <https://github.com/vinumeris/lighthouse/blob/master/common/src/main/java/lighthouse/protocol/Project.java>

Bitcoin Core
- core26: <https://bitcoincore.org/en/releases/26.0/>
- core28: <https://bitcoincore.org/en/releases/28.0/>
- core29: <https://bitcoincore.org/en/releases/29.0>
- core30: <https://bitcoincore.org/en/releases/30.0/>
- core31: <https://bitcoincore.org/en/releases/31.0/>
- core32: <https://github.com/bitcoin/bitcoin/blob/v32.0/doc/release-notes.md>
- policyh: <https://github.com/bitcoin/bitcoin/blob/master/src/policy/policy.h>
- truch: <https://github.com/bitcoin/bitcoin/blob/master/src/policy/truc_policy.h>
- wpp: <https://bitcoincore.org/en/doc/28.0.0/rpc/wallet/walletprocesspsbt>
- optech-ed: <https://bitcoinops.org/en/newsletters/2024/11/08/>

Consensus and covenant status
- amina: <https://aminagroup.com/research/bitcoin-fork-august-2026-bip-110-ecash-covenants-and-the-quantum-clock/>
- hoge: <https://hoge.gg/after-taproot-bitcoin-core-knots-data-war-2026/>
- btccom: <https://www.bitcoin.com/get-started/bitcoin-upgrades/>
- bip110a: <https://www.simplemining.io/insights/post/bip-110>
- bip110b: <https://knowingbitcoin.com/bip-110-split-check-your-knots-node/>
- bip110c: <https://www.techtimes.com/articles/322684/20260802/bitcoins-bip-110-soft-fork-dead-what-minority-chain-split-means-your-holdings.htm>

Fees
- fees1: <https://cryptoticker.io/en/what-is-the-mempool/>
- fees2: <https://www.tokenpost.com/news/investing/66247>

Tooling
- scure: <https://github.com/paulmillr/scure-btc-signer>
- scure-npm: <https://www.npmjs.com/package/@scure/btc-signer>
- bjs: <https://github.com/bitcoinjs/bitcoinjs-lib>
- bjs-npm: <https://www.npmjs.com/package/bitcoinjs-lib>
- bdkwasm: <https://github.com/bitcoindevkit/bdk-wasm>

OrangeCheck
- ocpledge: <https://ochk.io/pledge>
- ocgrammar: <https://ochk.io/docs/pledge/resolution-grammar>
- <https://github.com/orangecheck/oc-pledge-protocol>

Alternatives
- optech-cltv: <https://bitcoinops.org/en/topics/cltv-expiry-delta/>
- ll-timelocks: <https://docs.lightning.engineering/the-lightning-network/multihop-payments/timelocks>
- holdinv: <https://www.spark.money/glossary/hold-invoice>
- bark: <https://thebitcoinmanual.com/articles/bark/>
- arkpaper: <https://arxiv.org/pdf/2605.20952>
- arkspark: <https://www.spark.money/research/ark-protocol-explained>
- sparktrust: <https://www.spark.money/research/spark-statechain-operator-trust-assumptions>
- sparkfaq: <https://docs.spark.money/home/cn/faq>
- sparkexit: <https://raw.githubusercontent.com/blinkbitcoin/spark-unilateral-exit/d47fe9b209cf57ca26a6fd7a855ef47388384182/docs/mainnet-exit-case-study.md>
- liquidfaq: <https://help.blockstream.com/liquid-network/faqs/how-does-the-liquid-federations-multisig-work>
- liquidhack: <https://crypto.news/liquid-network-320-million-drain-cache-bug-unbacked-bitcoin/>
- elements: <https://github.com/ElementsProject/elements/blob/master/doc/tapscript_opcodes.md>
- dlc: <https://www.spark.money/tools/bitcoin-dlc-use-cases>
- fedimint: <https://fedimint.org>
- cashu: <https://cashu.space>

Passkeys
- prf1: <https://www.corbado.com/blog/passkeys-prf-webauthn>
- prf2: <https://developers.yubico.com/WebAuthn/Concepts/PRF_Extension/Developers_Guide_to_PRF.html>
- prf3: <https://lilting.ch/en/articles/passkeys-prf-extension-encryption-risk>

Law and regulation
- cfr303: <https://www.law.cornell.edu/cfr/text/17/227.303>
- cfr304: <https://www.law.cornell.edu/cfr/text/17/227.304>
- cfr10b9: <https://www.law.cornell.edu/cfr/text/17/240.10b-9>
- cfr15c24: <https://www.law.cornell.edu/cfr/text/17/240.15c2-4>
- regcrypto: <https://www.federalregister.gov/documents/2026/08/21/2026-17183/regulation-crypto-assets>
- whitecase: <https://www.whitecase.com/insight-alert/sec-proposes-regulation-crypto-assets-rulemaking>
- fincen: <https://www.fincen.gov/sites/default/files/2019-05/FinCEN%20Guidance%20CVC%20FINAL%20508.pdf>
- jonesday: <https://www.jonesday.com/en/insights/2019/06/fincen-consolidates-guidance>
- theblock: <https://www.theblock.co/news/regulation/2019-08-27-multi-sig-ecclesiastes-and-the-biggest-pot-of-coffee-in-the-world-37756>

Several status facts for late 2026 (covenant signaling, BIP-110, Ark, Spark, Liquid, passkey support, fees) come from secondary sources. Check them against primary sources before relying on them in a filing.

[bip341]: https://github.com/bitcoin/bips/blob/master/bip-0341.mediawiki
[bip342]: https://github.com/bitcoin/bips/blob/master/bip-0342.mediawiki
[bip174]: https://github.com/bitcoin/bips/blob/master/bip-0174.mediawiki
[bip370]: https://github.com/bitcoin/bips/blob/master/bip-0370.mediawiki
[bip327]: https://github.com/bitcoin/bips/blob/master/bip-0327.mediawiki
[bip373]: https://github.com/bitcoin/bips/blob/master/bip-0373.mediawiki
[bip119]: https://github.com/bitcoin/bips/blob/master/bip-0119.mediawiki
[bip347]: https://github.com/bitcoin/bips/blob/master/bip-0347.mediawiki
[bip348]: https://github.com/bitcoin/bips/blob/master/bip-0348.md
[bip443]: https://github.com/bitcoin/bips/blob/master/bip-0443.mediawiki
[bip446]: https://github.com/bitcoin/bips/blob/master/bip-0446.md
[wiki-contract]: https://en.bitcoin.it/wiki/Contract
[trucwiki]: https://en.bitcoin.it/wiki/TRUC
[lh-wallet]: https://github.com/vinumeris/lighthouse/blob/master/common/src/main/java/lighthouse/wallet/PledgingWallet.java
[lh-project]: https://github.com/vinumeris/lighthouse/blob/master/common/src/main/java/lighthouse/protocol/Project.java
[core26]: https://bitcoincore.org/en/releases/26.0/
[core28]: https://bitcoincore.org/en/releases/28.0/
[core29]: https://bitcoincore.org/en/releases/29.0
[core30]: https://bitcoincore.org/en/releases/30.0/
[core31]: https://bitcoincore.org/en/releases/31.0/
[core32]: https://github.com/bitcoin/bitcoin/blob/v32.0/doc/release-notes.md
[policyh]: https://github.com/bitcoin/bitcoin/blob/master/src/policy/policy.h
[truch]: https://github.com/bitcoin/bitcoin/blob/master/src/policy/truc_policy.h
[wpp]: https://bitcoincore.org/en/doc/28.0.0/rpc/wallet/walletprocesspsbt
[optech-ed]: https://bitcoinops.org/en/newsletters/2024/11/08/
[amina]: https://aminagroup.com/research/bitcoin-fork-august-2026-bip-110-ecash-covenants-and-the-quantum-clock/
[hoge]: https://hoge.gg/after-taproot-bitcoin-core-knots-data-war-2026/
[btccom]: https://www.bitcoin.com/get-started/bitcoin-upgrades/
[bip110a]: https://www.simplemining.io/insights/post/bip-110
[bip110b]: https://knowingbitcoin.com/bip-110-split-check-your-knots-node/
[bip110c]: https://www.techtimes.com/articles/322684/20260802/bitcoins-bip-110-soft-fork-dead-what-minority-chain-split-means-your-holdings.htm
[fees1]: https://cryptoticker.io/en/what-is-the-mempool/
[fees2]: https://www.tokenpost.com/news/investing/66247
[scure]: https://github.com/paulmillr/scure-btc-signer
[scure-npm]: https://www.npmjs.com/package/@scure/btc-signer
[bjs]: https://github.com/bitcoinjs/bitcoinjs-lib
[bjs-npm]: https://www.npmjs.com/package/bitcoinjs-lib
[bdkwasm]: https://github.com/bitcoindevkit/bdk-wasm
[ocpledge]: https://ochk.io/pledge
[ocgrammar]: https://ochk.io/docs/pledge/resolution-grammar
[optech-cltv]: https://bitcoinops.org/en/topics/cltv-expiry-delta/
[ll-timelocks]: https://docs.lightning.engineering/the-lightning-network/multihop-payments/timelocks
[holdinv]: https://www.spark.money/glossary/hold-invoice
[bark]: https://thebitcoinmanual.com/articles/bark/
[arkpaper]: https://arxiv.org/pdf/2605.20952
[arkspark]: https://www.spark.money/research/ark-protocol-explained
[sparktrust]: https://www.spark.money/research/spark-statechain-operator-trust-assumptions
[sparkfaq]: https://docs.spark.money/home/cn/faq
[sparkexit]: https://raw.githubusercontent.com/blinkbitcoin/spark-unilateral-exit/d47fe9b209cf57ca26a6fd7a855ef47388384182/docs/mainnet-exit-case-study.md
[liquidfaq]: https://help.blockstream.com/liquid-network/faqs/how-does-the-liquid-federations-multisig-work
[liquidhack]: https://crypto.news/liquid-network-320-million-drain-cache-bug-unbacked-bitcoin/
[elements]: https://github.com/ElementsProject/elements/blob/master/doc/tapscript_opcodes.md
[dlc]: https://www.spark.money/tools/bitcoin-dlc-use-cases
[fedimint]: https://fedimint.org
[cashu]: https://cashu.space
[prf1]: https://www.corbado.com/blog/passkeys-prf-webauthn
[prf2]: https://developers.yubico.com/WebAuthn/Concepts/PRF_Extension/Developers_Guide_to_PRF.html
[prf3]: https://lilting.ch/en/articles/passkeys-prf-extension-encryption-risk
[cfr303]: https://www.law.cornell.edu/cfr/text/17/227.303
[cfr304]: https://www.law.cornell.edu/cfr/text/17/227.304
[cfr10b9]: https://www.law.cornell.edu/cfr/text/17/240.10b-9
[cfr15c24]: https://www.law.cornell.edu/cfr/text/17/240.15c2-4
[regcrypto]: https://www.federalregister.gov/documents/2026/08/21/2026-17183/regulation-crypto-assets
[whitecase]: https://www.whitecase.com/insight-alert/sec-proposes-regulation-crypto-assets-rulemaking
[fincen]: https://www.fincen.gov/sites/default/files/2019-05/FinCEN%20Guidance%20CVC%20FINAL%20508.pdf
[jonesday]: https://www.jonesday.com/en/insights/2019/06/fincen-consolidates-guidance
[theblock]: https://www.theblock.co/news/regulation/2019-08-27-multi-sig-ecclesiastes-and-the-biggest-pot-of-coffee-in-the-world-37756
