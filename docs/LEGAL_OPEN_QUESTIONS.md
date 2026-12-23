# Legal open questions

**None of this is legal advice.** It lists what counsel must answer, what the research found, and
what Cohold does until then. Nothing here should be relied on as a statement of the law.

As of 2026-12-01. "S" numbers are sources in `docs/research/LANDSCAPE.md`. Settlement points cite
`docs/research/SETTLEMENT.md` by section and by its link names (for example `[cfr303]`). The marks
"(inferred)" and "(not re-checked)" are carried over from the research. "(Not in research)" means
the research did not cover the point, so counsel starts from nothing.

Product questions with recommended defaults are in `docs/OPEN_QUESTIONS.md`. What the code does is
in `docs/ARCHITECTURE.md`, and the attacks this list touches are in `docs/THREAT_MODEL.md`.

## At a glance

"Now" means Phase 1 as running today: ventures are forming, founders are getting shares and owners
are voting. "Phase 2" means before Cohold helps any venture raise from outside investors.

| # | Question | Needed |
|---|---|---|
| Q1 | Can the signed register be the company's legal stock ledger? | Now |
| Q2 | How does the charter bind the company, and which governs when it and the entity's documents disagree? | Now |
| Q3 | Do share-weighted ballots and resolutions count as stockholder action? | Now |
| Q4 | Is anyone a transfer agent, and when must one be registered? | Now, and Phase 2 |
| Q5 | Which exemption does a raise use? | Phase 2 |
| Q6 | Does the locked assurance contract fit the rules on holding investor funds? | Phase 2 |
| Q7 | Could Cohold be a funding portal, broker-dealer, exchange or adviser? | Now, and Phase 2 |
| Q8 | Could patron gifts or imported Cosign supporters be treated as securities offers? | Now |
| Q9 | Does anyone in settlement hold funds or transmit money? | Phase 2 |
| Q10 | Who checks investors' identity, eligibility and sanctions? | Phase 2 |
| Q11 | Is a public register lawful under privacy law? | Now |
| Q12 | Tax, and 83(b) elections for vesting founder shares | Now |
| Q13 | Are vesting, forfeiture and founder removal terms in the charter enforceable? | Now |
| Q14 | Are drag-along, tag-along, right of first refusal and transfer limits enforceable? | Now |
| Q15 | Is a BIP-322 signature a valid electronic signature? | Now |
| Q16 | Cross-border issuers and investors | Now for issuers, Phase 2 for investors |
| Q17 | How does the register follow the law when a key is lost or a court orders a transfer? | Now |

---

## Q1. Can the signed register be the company's legal stock ledger?

**Question.** For a Delaware corporation, can Cohold's signed, Bitcoin-anchored records be the stock
ledger under DGCL 224, so that 219(c) makes them the only evidence of who may vote? The same for
Nevada, Texas and Wyoming corporations, and for LLC unit registers. If not, what are they in law?

**Why it matters.** It decides whether a vote on Cohold is a stockholder action or a poll, whether
the cap table on a venture page is the cap table, and what happens when the two disagree.

**What the research found.**

- DGCL 224 (since August 1, 2017) allows records "including its stock ledger" on distributed
  networks. A ledger kept that way must be able to produce the 219 and 220 lists, record what 156,
  159, 217(a) and 218 require, record transfers under UCC Article 8, and convert to paper within a
  reasonable time (S46, S47, S48).
- 219(c): the stock ledger is "the only evidence" of who may examine the list or vote (S48).
- Shares are certificated unless the board resolves otherwise (158). After each issue or transfer of
  uncertificated shares the holder must get a notice with what a certificate would show, including
  202(a) restrictions (151(f)) (S49).
- A ledger with keys but no names and addresses fails 219(c) (LANDSCAPE.md section A, inferred).
- For uncertificated shares, a transfer happens when the issuer registers it. A key moving does not
  move a share unless the company made that event its registration (inferred; Article 8 not
  re-checked).
- Nevada NRS 78.0297 allows a stock ledger on a blockchain, with paper on request; NRS 86.138 does
  the same for LLCs (S54, S55). Texas SB 1859 covers distributed records, but current section
  numbers were not confirmed (S52, S53). Wyoming treats a "certificate token" as a share
  certificate (S50, S51). The Delaware LLC Act was not researched (not in research).
- A Wyoming DUNA and a Cayman foundation company have no owners at all; a Marshall Islands DAO LLC
  can have economic interests (LANDSCAPE.md section C, S66 to S71).

**Cohold today.** The register is a signed governance and cap table record. It carries display
names and Bitcoin addresses, not legal names or postal addresses. `register_ref` exists for a salted
commitment to a private entry, but is always empty. There is no board resolution template, no
151(f) notice, no 219 list, no paper export and no transfer record. A formation may name an entity
and list its documents by hash (`Entity` in `protocol/src/types.ts`). The entity forms offered are
C corporation, LLC, DUNA, DAO LLC, foundation, cooperative and other, and holdings are called
"shares" for all of them.

**What changes with the answer.**

- **Yes, with conditions.** Build the private register (legal names, addresses, tax status) behind
  `register_ref`; generate a 158 resolution and a 224 bylaw clause naming the system, its keys and
  its authoritative copy; send 151(f) notices with legends; export 219 and 220 lists and paper;
  add a transfer record that the registrar signs. The registrar becomes the company's officer or
  agent of record.
- **No, or not yet.** Say on every venture page and before every signature that the register
  mirrors the company's legal ledger and that the legal ledger governs. Add a reconciliation step.
- **Forms with no owners.** Stop calling holdings "shares" for a DUNA or a foundation.

## Q2. How does the charter bind the company, and which governs on conflict?

**Question.** Cohold's "charter" is a signed record. The company also has a certificate of
incorporation (also called a charter in Delaware), bylaws, and often stockholder and restricted
stock agreements. Is Cohold's charter a contract among the holders and the company, a stockholders'
agreement, or something to be adopted into the bylaws? When it and those documents disagree, which
wins? Is the name "charter" itself a problem?

**Why it matters.** Every promise Cohold makes (founders bound too, owners can remove founders,
vested shares survive) is only as strong as the document that carries it in law.

**What the research found.** Little directly (not in research). LANDSCAPE.md section A says a
Delaware company must adopt the ledger by board resolution and bylaw or charter provision (inferred
checklist). Section F notes that confidential voting and many voting details are set by bylaws
(inferred).

**Cohold today.** The formation record holds the whole charter and every founder and first holder
signs it. The entity may be named at formation or not at all. Formation documents are listed by
hash, and each "should in turn reference this charter by its record id"; nothing checks that.
Holders who join later sign an `issue` record that names the venture, not the charter's text. An
amendment takes effect by owner vote with no board step.

**What changes with the answer.**

- If the charter must live in the bylaws or a stockholders' agreement, generate that document from
  the charter, have the company adopt it, and record its hash in the formation.
- If later holders must sign the charter itself, the `issue` record (or a joinder record) must carry
  the charter version's id. That is a protocol change.
- If amendments need a board step (DGCL 242 for the certificate, not re-checked), add a board
  approval record before a charter change takes effect.
- If "charter" confuses, rename it in the product before more ventures form.

## Q3. Do share-weighted ballots and resolutions count as stockholder action?

**Question.** Does a Cohold vote (a proposal, signed ballots anchored before a closing block, and a
resolution anyone can record) meet Delaware's rules for meetings, written consents, proxies, record
dates and director elections? Which parts need a board resolution first?

**Why it matters.** A vote that is not a valid stockholder action changes nothing in law, even if
the register enacts it.

**What the research found.**

- No general secret ballot rule for private companies. Director elections at a meeting are by
  written ballot unless the charter says otherwise, and the board may allow electronic ballots
  (211(e)) (S48).
- Stockholders may act by written consent without a meeting unless the charter forbids it; when the
  action is less than unanimous, those who did not consent must be told promptly (228) (S48).
- Proxies may be granted by electronic transmission and last 3 years unless stated (212) (S48).
- Record dates: for a meeting, 10 to 60 days before it and not before the board's resolution; for a
  consent, no more than 10 days after the board's resolution (213) (S48, partly not re-checked).
- The voting list must be open to stockholders for 10 days before a meeting (219) (S48).
- Federal proxy rules apply only to Section 12 registrants (not re-checked).

**Cohold today.** Any owner or seated founder can open a vote. Weights are fixed when the proposal
takes effect, which acts like a record date chosen by the proposer, not the board. A vote stays open
at least 1,008 blocks (about a week) by default, though `docs/THREAT_MODEL.md` T3 shows that minimum
can be cut short today. A result is recorded either after the close ("deadline") or as soon as the
yes votes are a majority of all votes ("consent"); a consent result can also be recorded after the
close (THREAT_MODEL.md T4). There are no meetings, no notice to holders who did not consent, and no
proxies. Ballots are public.

**What changes with the answer.**

- Map each decision type to a corporate act: consent for most, a meeting for director elections if
  required. Add a board record where the board must act first.
- Set record dates by rule, not by the proposer's timing.
- Send 228 notices to non-consenting holders, and 219 lists before any meeting.
- Decide whether a consent result recorded after the close is valid, and change the fold if not.

## Q4. Is anyone a transfer agent, and when must one be registered?

**Question.** An issuer keeping its own ledger is a transfer agent by definition. When must it, or
Cohold, or a partner, register? Is Cohold software or an agent, given that its server decides which
records are published, holds the proofs and shows the state? How do the 12(g) holder counts work
when every holder is a holder of record? Does the register's design fit the SEC's September 2026
proposal on blockchain master securityholder files?

**Why it matters.** Performing transfer agent work for a Section 12 security without registering is
unlawful, and Phase 2's preferred exemptions need a registered agent.

**What the research found.**

- An issuer acting for itself is a transfer agent; the rules cover it (S58).
- Registration is required only for "qualifying securities", those registered under Section 12
  (S59).
- 12(g): more than $10M in assets plus 2,000 holders of record, or 500 non-accredited (not
  re-checked). Every direct onchain holder counts (inferred).
- Reg CF holders can be left out of the 12(g) count only if the issuer is current in its reports,
  has no more than $25M in assets and has engaged a registered transfer agent (Rule 12g-6) (S60).
  Reg A Tier 2 has a parallel rule that also needs a registered agent (Rule 12g5-1(a)(7)) (S61).
- The proposal of September 1, 2026 lets a registered agent use a blockchain as its master
  securityholder file only if it keeps "exclusive control" at all times; it would allow only one
  recordkeeping agent per issue and would govern restrictive legends. Comments closed November 3,
  2026; no final rule was found (S62 to S65).
- A vendor whose issuer customers sign and control their own entries is a tool, not an agent
  (inferred).

**Cohold today.** Cohold holds no keys. The registrar (by default a majority of the seated founders) signs
issues and key changes. But some changes in who owns what happen without the registrar: when a
founder's seat lapses, is removed or resigns, their unvested shares are cancelled; milestone shares
vest by an owner vote or a counterparty's signature. Cohold's server decides which records enter the
public bundle (`published_at`, `withdrawn_at`) and which it refuses. It does not count holders of
record. A charter can name a registrar's own keys (`registrar.by = "keys"`), which is the hook for a
transfer agent.

**What changes with the answer.**

- If the publication gate makes Cohold a recordkeeper, Cohold must give that role to the issuer or
  a partner, or register.
- If "exclusive control" means one writer for every change in holdings, cancellations and milestone
  vesting must also need the registrar's signature. That is a protocol change.
- Track holders of record and warn as a venture nears the 12(g) lines.
- For Reg CF or Reg A ventures, require a registered agent as registrar before the raise.

## Q5. Which exemption does a raise use?

**Question.** Reg CF, Reg D 506(b) or 506(c), Reg A, or Reg S for non-US buyers? Is bitcoin
acceptable consideration in each, and how are dollar limits measured when the price is in sats?

**Why it matters.** The exemption decides who may invest, how much, who must stand between issuer and
investor, how funds are held, and what Cohold may show.

**What the research found.**

- **Reg CF.** $5M per rolling 12 months, only through a registered funding portal or broker-dealer.
  Non-accredited limits: if income or net worth is under $124,000, the greater of $2,500 or 5%;
  otherwise 10%, capped at $124,000. One-year resale restriction (not re-checked). The petition to
  raise the cap to $20M has no Commission action (S5 to S9).
- **506(b).** No general solicitation; unlimited accredited investors and up to 35 sophisticated
  non-accredited ones with disclosure (not re-checked).
- **506(c).** General solicitation allowed; every buyer accredited and verified. A March 2025 staff
  letter lets a high minimum investment ($200,000 for people, $1,000,000 for entities accredited by
  assets) plus written representations count as reasonable verification (S75, S76). Credential-based
  paths to accredited status were put out for comment in September 2026; nothing is effective
  (S77, S78).
- **Reg A.** Tier 1 up to $20M, Tier 2 up to $75M a year (S79). Tier 2 needs a registered transfer
  agent for the 12(g) exclusion (S61).
- **Reg S.** Offshore sales with no directed selling efforts in the US. Equity of a non-reporting US
  issuer is Category 3: a one-year distribution compliance period, buyer certification, legends, and
  the issuer must refuse to register transfers not made under Reg S (not re-checked). Charter-enforced
  transfer rules are a natural way to meet that last condition (inferred).
- **No shortcut.** Format does not change the law (S1 to S4). The Innovation Exemption covers only
  exchange-listed stock (S12 to S14). Proposed Regulation Crypto Assets excludes tokenized securities
  (S15 to S17). CLARITY stalled in the Senate (S18 to S20).
- Bitcoin as consideration and limits priced in sats are open (SETTLEMENT.md section 11, question 4).

**Cohold today.** No raise exists. Decision D12 in `docs/DECISIONS.md`: Phase 1 lists no offerings,
matches no investors and touches no money.

**What changes with the answer.**

- **Reg CF:** a registered portal or broker-dealer partner, a registered transfer agent, per-investor
  limits, and the escrow conflict in Q6.
- **506(c):** accreditation checks before any lock; the issuer can run the raise with Cohold as a
  tool if Cohold takes no transaction-based pay (inferred).
- **506(b):** no public raise page at all, and care with what venture pages already show (Q7, Q8).
- **Reg A:** audited financials, offering statements, a registered agent.
- **Reg S:** the registrar must refuse non-compliant transfers, so a transfer record and its checks
  must exist first.

## Q6. Does the locked assurance contract fit the rules on holding investor funds?

**Question.** In Cohold's Phase 2 design each backer locks their own sats in a Taproot output that
only their key can spend, pre-signs an all-or-nothing payment to the venture, and pre-signs refunds
that an independent cancellation agent can complete (SETTLEMENT.md section 5). Does that satisfy,
conflict with, or need relief from the rules on who holds investor money?

**Why it matters.** If a script lock does not count, the default design changes, and with it the
strength of every commitment.

**What the research found** (SETTLEMENT.md sections 4 and 11):

- Reg CF Rule 303(e) requires investors' money to go to a qualified third party (a broker-dealer,
  bank or credit union) that holds it and later sends it on or returns it `[cfr303]`. A funding
  portal may not hold or handle investor funds (FINRA Rule 300(c)(2)(iv), S80).
- Investors may cancel until 48 hours before the deadline and not after; material changes need
  reconfirmation within 5 business days `[cfr304]`.
- An all-or-none offering must return funds promptly if the condition fails (Rule 10b-9) `[cfr10b9]`.
- A broker-dealer in a contingent offering must use a separate bank account or bank escrow
  (Rule 15c2-4) `[cfr15c24]`.
- Open points: whether a bank or broker-dealer can act as the cancellation agent; whether holding a
  co-signing key counts as holding funds; whether the agent's cutoff 288 blocks (about 48 hours)
  before the deadline meets 227.304; whether refunds pushed at the deadline, with a fallback about 4
  days later, are prompt; when the sale is complete (broadcast, first confirmation or six); and
  whether unclaimed refunds raise escheat duties (section 11, questions 2, 3, 5, 6, 7, 13 and 14).

**Cohold today.** Not built. The recommended default is the locked contract; the fallback is the
same transaction with unlocked inputs, which a backer can revoke at any time; paying on close is the
last resort, and then the raise must not be called all-or-nothing (`docs/DECISIONS.md` D13).

**What changes with the answer.** If a lock is not allowed under the chosen exemption, the fallback
becomes the default and commitments are weak in the final 48 hours. If a qualified third party must
hold funds, that party becomes the agent, or the raise moves to an exemption without the rule.

## Q7. Could Cohold be a funding portal, broker-dealer, exchange or adviser?

**Question.** What may Cohold show and charge for without becoming an intermediary, now and once
ventures raise?

**Why it matters.** Acting as an unregistered intermediary is a violation, and Phase 2 depends on
staying a tool or partnering with someone registered.

**What the research found** (LANDSCAPE.md section E):

- A funding portal may not give advice, solicit purchases, pay for solicitation or handle investor
  funds (S80).
- Signs of broker-dealer activity: transaction-based pay, soliciting or recruiting investors,
  negotiating, handling funds, advising on merits, matching investors to deals. The 2020 finder
  exemption was never adopted (S81).
- Bringing together orders of buyers and sellers is exchange or ATS activity (Rule 3b-16, not
  re-checked). Advice about specific securities for pay is adviser activity.
- Safe in Phase 1 (inferred): charter tools, ledger tools the issuer controls, votes among existing
  owners, a verifier, OCF import and export, flat pricing. Avoid (inferred): "this company is
  raising" pages, collecting expressions of interest, directories that match investors to companies,
  fees tied to amounts, rating deals, touching funds or keys, matching secondary trades.

**Cohold today.** A public directory lists ventures (`/ventures`; `listed` is true by default).
Venture pages show cap tables, votes, updates and a way for patrons to give sats.
No raise pages, no fees yet; pricing is meant to be flat (`docs/OPEN_QUESTIONS.md` item 8).

**What changes with the answer.** Whether ventures that raise may stay in the directory, what a
venture page may say during a raise, whether patron giving must pause during one, and whether
Phase 2 needs a portal or broker-dealer partner from day one.

## Q8. Could patron gifts or imported Cosign supporters be treated as securities offers?

**Question.** Patrons can give sats to a venture over Lightning, and supporters of an OC Cosign
project can be imported and shown on the venture page. Could either be an offer of securities,
general solicitation for a later raise, or an expression of interest? Does any of it make Cohold a
money transmitter?

**Why it matters.** Gifts shown beside a cap table, by people who may later invest, are close to the
line the research tells Phase 1 to avoid.

**What the research found.** Only the general guidance in Q7: avoid "this company is raising" pages
and collecting expressions of interest (inferred). Gifts, donations to for-profit companies and
crowdfunding pledges were not researched (not in research).

**Cohold today** (see `docs/THREAT_MODEL.md` section 6). The patron's wallet pays the
founders' own Lightning provider; Cohold asks that provider for an invoice and checks payment, and
never holds sats. The page says gifts buy no shares and no say. Imported Cosign supporters keep
their names, amounts and notes, with the Cosign project's goal and settled total; their status is
"Cosign's word". Gifts are recorded in Cohold's database, not in the signed register.

**What to ask.**

- Can a gift become an investment contract if the founders promise future equity, perks tied to
  success, or better terms in a later raise?
- Do gift pages count as general solicitation, which would rule out a later 506(b) raise?
- Are imported Cosign pledges commitments or expressions of interest?
- Does asking a provider for an invoice on a patron's behalf, or showing payment proof, make Cohold
  a payment processor or money transmitter?
- Tax: gifts to a company are its income and not deductible for the giver (not in research). What
  must the page say?

**What changes with the answer.** Separate gift pages from raise pages, pause gifts during a raise,
forbid converting gifts into shares, or drop patron gifts for ventures that intend to raise.

## Q9. Does anyone in settlement hold funds or transmit money?

**Question.** In the Phase 2 design, does the venture's settlement key, the cancellation agent's
key, or Cohold (which serves the wallet code, assembles transactions and chooses which locks are
included) become a custodian, money transmitter or wallet provider, federally or under state law?
Is a passkey-derived browser wallet "self-hosted" when Cohold serves its code?

**Why it matters.** Any of those roles needs licenses that Cohold does not want.

**What the research found.** FinCEN's 2019 guidance treats a provider that only adds a second
authorization key, while the owner keeps control, as not a money transmitter `[fincen]`. The locked
design sits closer to that pattern than a 2-of-3 escrow, because every spend path needs the backer's
key (SETTLEMENT.md section 3.3, inferred, needs counsel). Open: SETTLEMENT.md section 11, questions
8, 9 and 15.

**Cohold today.** Phase 1 holds no keys and touches no funds. The passkey key in the browser is a
signing key for records, not a wallet.

**What changes with the answer.** A separate wallet entity or origin, external wallets only, or a
licensed agent.

## Q10. Who checks investors' identity, eligibility and sanctions?

**Question.** Who must verify identity, accreditation, investment limits and sanctions status for
each backer: the issuer, the portal, the agent or Cohold? Where are those records kept and for how
long? How does the Travel Rule apply to an exchange withdrawal into a lock address?

**Why it matters.** Money from an ineligible or sanctioned source reaching a venture is a violation
for someone, and a public register must not leak the checks.

**What the research found.** SETTLEMENT.md puts an eligibility attestation before any lock (section
5.5, step 2), kept private with only its hash referenced, and asks who screens and how the Travel
Rule applies (section 11, question 10). Reg CF limits need income or net worth (S5, S6). 506(c)
needs reasonable verification (S75, S76). Across required KYC for its token-to-equity exchange, and
accreditation for US holders (S35 to S37).

**Cohold today.** No investors and no checks. Cohold sign-in proves an email, an orangecheck
identity or a key, not a legal identity.

**What changes with the answer.** Whether Cohold integrates a KYC provider or relies on a partner's,
what goes in the private register, and how excluded locks are refunded.

## Q11. Is a public register lawful under privacy law?

**Question.** Publishing holders' chosen names, Bitcoin addresses, holdings and how each voted, in
records that can never be erased: is that lawful under GDPR, CCPA and similar laws? Who is the
controller, the company or Cohold? Is a Bitcoin address personal data, and is a salted hash of a
private register entry? Does a public register show more than DGCL 219 and 220 let stockholders see,
so that holders must agree to it?

**Why it matters.** Records cannot be taken back once copied. A rule that needs erasure cannot be met
after the fact.

**What the research found.** Open ballots are lawful and normal for private companies; a public
verifiable ledger shows more than Delaware's stockholder-list inspection right does; consider
pseudonymous public records with identities held by the company and shown to owners on request
(LANDSCAPE.md item 7 and section F, inferred). The 219 list is open to stockholders for a germane
purpose for 10 days before a meeting (S48); 220 inspection needs a proper purpose (not re-checked).
Data protection law was not researched (not in research).

**Cohold today.** Public: display names, addresses, holdings, vesting, ballots, signing times, entity
details. Private to Cohold: emails, which keys belong to whom, IP prefixes in sessions, and an audit
log that keeps full emails on sign-in events. Legal identity is meant for an encrypted private
register (Phase 2, via OC Lock) behind `register_ref`, which is empty today. Anyone can delete their
account from /key: that erases what Cohold keeps privately (THREAT_MODEL T19), never the register.
The terms and privacy page name the operator: Atypic, based in Alaska, United States.

**What changes with the answer.** Pseudonymous names by default, an explicit statement of what
becomes public at the moment of signing, a retention limit for sessions and audit data, a data
processing agreement with each company, and perhaps hiding names from the public page while keeping
them in records.

## Q12. Tax, and 83(b) elections for vesting founder shares

**Question.** Founder shares are issued at formation and vest on a block-height schedule; unvested
shares are cancelled if a seat ends, and a removal without cause accelerates 25% of what is left.
Do these shares need an 83(b) election, and from what date does the 30-day window run: the
formation's declared height, the block that anchors the last signature, or the date the entity
issues the shares? Does cancellation without payment, rather than repurchase at cost, change the
tax result? Does acceleration create income? What evidence supports QSBS?

**Why it matters.** A missed 83(b) can cost founders heavily, and the date question is new because
the schedule runs on blocks.

**What the research found.** C corporations pay 21% and QSBS may apply (not re-checked); LLCs pass
through, with K-1s to every member and a publicly traded partnership risk if units trade freely (not
re-checked). A DUNA is said to be taxed as a corporation (S72); a Marshall Islands for-profit DAO
LLC pays about 3% of gross revenue (S73); Cayman has no income tax, with CARF reporting coming (S71,
S74). 83(b), vesting by block height and grant dates were not researched (not in research).

**Cohold today.** Nothing tax-related is recorded: no price paid, no grant date, no 83(b) reminder.
Block heights convert to estimated dates on screen.

**What changes with the answer.** Record the price paid and the grant date, remind founders of the
83(b) deadline, perhaps switch from cancellation to a repurchase right, and produce K-1 data for
LLCs.

## Q13. Are vesting, forfeiture and founder removal terms in the charter enforceable?

**Question.** The charter says founders hold seats for terms that lapse unless owners renew them,
that owners can remove founders with or without cause, that unvested shares are cancelled when a
seat ends, and that vested shares always survive. Are these enforceable as written, and against
whom?

**Why it matters.** "Founders are bound too" is the core of the product (`docs/DECISIONS.md` D9).

**What to ask** (not in research, except where marked):

- What is a "founder seat" in corporate law: a director, an officer, an employee, or none of these?
  Stockholders elect and remove directors; officers serve at the board's pleasure; employment law
  governs jobs. A removal vote on Cohold may need a matching board or stockholder act.
- Is cancelling unvested shares a valid forfeiture, or must it be a repurchase under a restricted
  stock agreement? 202(a) restrictions bind a holder only if noted conspicuously or actually known
  (not re-checked).
- The charter has no definition of "cause". Removal for cause has a lower default threshold than
  removal without cause, and no acceleration. Who decides whether cause existed?
- Can a seat lapse automatically at a block height, with no act by anyone?
- Unvested founder shares vote by default, including on that founder's removal. Is that consistent
  with the company's documents?

**Cohold today.** The fold enforces all of this mechanically (`endSeat` in `protocol/src/fold.ts`).
The legal documents behind it are the company's own, and nothing ties them together except hashes
and the founders' signatures.

**What changes with the answer.** Generate a restricted stock agreement and board resolutions that
match the charter, add a definition of cause, or change the fold (repurchase instead of cancel, or a
board record before a removal takes effect).

## Q14. Are drag-along, tag-along, right of first refusal and transfer limits enforceable?

**Question.** The default charter sets a one-year lockup, a two-week right of first refusal, holders
limited to approved addresses, a drag-along at 75% of votes and a tag-along. Are these enforceable
when stated in a signed charter? Do they need to be in the certificate, the bylaws, or a
stockholders' agreement each holder signs, and noted on each 151(f) notice?

**Why it matters.** These terms decide what happens in a sale, and the register does not enforce any
of them.

**What the research found.** 202(a) transfer restrictions bind a holder only if noted conspicuously on
the certificate or 151(f) notice, or actually known (not re-checked). Reg S needs the issuer to refuse
non-compliant transfers, and charter rules fit that (inferred). Reg CF has a one-year resale
restriction and Reg D securities are restricted under Rule 144 (not re-checked). The September 2026
proposal would make transfer agents refuse to facilitate unregistered transactions (S62 to S65).
Drag-along and tag-along enforceability was not researched (not in research).

**Cohold today.** Phase 1 has no transfer record and no sale action. A sale or dissolution vote
records a decision; nothing moves. Holders who join after formation never sign the charter's text
(Q2).

**What changes with the answer.** Put these terms in a document every holder signs, print them as
legends, and build a transfer record whose registrar checks lockup, right of first refusal and
approved holders before signing.

## Q15. Is a BIP-322 signature a valid electronic signature?

**Question.** Is a Bitcoin key's BIP-322 signature over an OC Stamp (which hashes the record's bytes)
an electronic signature under ESIGN and UETA, and under DGCL's own electronic signature and
transmission rules? What evidence ties the key to the person? Is a wallet user who signs a 64-character
hash showing intent to sign the record?

**Why it matters.** Formation, issues, ballots and consents are all such signatures. If they do not
count, nothing on the register counts.

**What the research found.** DGCL 116 (added 2022) allows corporate documents to be signed and
delivered electronically (not re-checked). Proxies by electronic transmission (212), electronic
ballots the board allows (211(e)) and written consents (228) are recognized (S48). 151(f) notices may
go by electronic transmission (S49). ESIGN and UETA were not researched (not in research).

**Cohold today.** The person sees the record in plain words and, on request, its exact bytes and the
stamp text before signing (`web/app/r/[id]/SignPanel.tsx`). The key is linked to the person's
account by a signed statement kept by Cohold (`cohold.keys.statement` and `signature`); the account
is linked to an email, an orangecheck identity, or nothing (passkey-only accounts). The record shows a
display name. Wallet users sign only the stamp id.

**What changes with the answer.** Add consent to electronic records before first signing, keep
attribution evidence for a set period, or put a short human statement of intent in the signed bytes
(a protocol change).

## Q16. Cross-border issuers and investors

**Question.** Which non-US corporate laws let a signed register be the share register? When does
offering to US persons from abroad, or to non-US persons from the US, bring in each side's rules?
What do local prospectus, sanctions and withholding rules require?

**Why it matters.** Anyone anywhere can form a venture on Cohold today, and the jurisdiction is a
label.

**What the research found.** Reg S mechanics (not re-checked; see Q5). The DUNA, Marshall Islands DAO
LLC and Cayman foundation company, their tax gist, and that only ordinary companies sell real equity
(S66 to S74). Regulated Bitcoin-native securities exist only offshore (S38 to S40). Across limited US
equity to accredited holders (S35 to S37). Non-US company law and EU or UK offering rules were not
researched (not in research).

**Cohold today.** `Entity.jurisdiction` is free text in ISO 3166-2 style, and the form can be a
non-US one. Nothing differs by jurisdiction.

**What changes with the answer.** Per-jurisdiction templates and wording, refusing "shares" for forms
without owners, and limits on which investors can take part in Phase 2.

## Q17. How does the register follow the law when a key is lost or a court orders a transfer?

**Question.** What process replaces a lost key, as for a lost share certificate? How should the
register record a transfer by court order, on death, on divorce, in bankruptcy, or a sanctions freeze?
Can a registrar-only record for these cases exist without breaking the promise that nobody's
holdings move without their key?

**Why it matters.** Today a holder who loses their only key can never move their shares on the
register, and a court order has nowhere to go, so the register and the law drift apart
(`docs/THREAT_MODEL.md` T10 and T21).

**What the research found.** Not researched (not in research). The single-writer model of the
September 2026 proposal implies the registrar would make such entries (S62 to S65, inferred).

**Cohold today.** A key change needs the old key, the new key and the registrar. There is no recovery
or forced transfer record.

**What changes with the answer.** A recovery record (registrar plus owner vote plus a waiting period
in which the old key can object) and a court-order record signed by the registrar with the order's
hash. Both are protocol changes.
