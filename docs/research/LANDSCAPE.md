# Cohold: legal and market landscape

As of 2026-12-01. Prepared for the Cohold founders.

**This is not legal advice.** It is a research map for working with securities and corporate counsel. Every decision below should be checked by a lawyer before Cohold relies on it.

How to read the markers:

- **(inferred)** means my own reasoning from the sources, not something a source says.
- **(not re-checked)** means background knowledge of a statute or rule that I did not re-read in a 2026 source during this pass. It is likely right but should be confirmed.
- Everything else was read in a source listed at the bottom. Most sources were law firm summaries, press releases, statute pages and search summaries. Only some primary documents were opened directly. Where that matters, the row says so.

---

## What this means for Cohold

1. **Phase 1 as designed needs no SEC or FINRA registration (inferred).** A signed charter, a cap table, share-weighted votes and a verifier do not make Cohold a funding portal, broker-dealer, exchange or registered transfer agent. That holds only while Cohold lists no raises, matches no investors, handles no money, gives no investment advice, charges no fee tied to amounts raised or traded, and runs no secondary trading. Price Phase 1 as a flat subscription.
2. **The company's signed record can legally be its stock ledger.** Delaware §224 (since 2017), Nevada NRS 78.0297 (2019) and Texas (SB 1859, 2019) allow the stock ledger on a distributed network. Wyoming allows share "certificate tokens". The company must adopt it: a board resolution for uncertificated shares (§158), a ledger that can produce the stockholder list, record Article 8 transfers and print to paper (§224), and a written or electronic notice to each holder after every issue or transfer (§151(f)). Cohold should generate all of these. The ledger must carry holder names and addresses, not only keys.
3. **A private company can be its own transfer agent without registering.** Registration applies only to classes registered under Exchange Act Section 12. Phase 2 changes this. The Reg CF and Reg A Tier 2 exemptions from 12(g) registration both require a **registered** transfer agent. So Phase 2 needs a registered transfer agent partner, or a clean export to one.
4. **Design so one party alone controls writes to the ledger.** The SEC's September 2026 transfer agent proposal lets a registered agent use a blockchain as the master securityholder file only if it keeps "exclusive control" at all times. Let the issuer's key (later a transfer agent's key) be the only writer of ledger entries. Treat the Bitcoin anchor as public evidence, not as the authority (inferred).
5. **Every direct holder is a holder of record.** Onchain direct registration has no street-name pooling. A company with more than $10M in assets reaches the 12(g) thresholds (2,000 holders, or 500 non-accredited) sooner (not re-checked). The verifier should track holder counts and flag these thresholds (inferred).
6. **No 2026 shortcut covers private company shares.** SEC staff said in January 2026 that format does not change the law. The Innovation Exemption covers only exchange-listed (NMS) stock. Proposed Regulation Crypto Assets excludes tokenized securities. CLARITY stalled in the Senate. Phase 2 runs on existing exemptions: Reg D 506(b) and 506(c), Reg CF ($5M, only through a registered portal or broker), Reg A, and Reg S.
7. **Owner ballots can default to open.** Delaware does not require secret ballots for private companies. Written consents are signed by nature. One caution: a public verifiable ledger shows more than Delaware's stockholder-list inspection right does. Consider pseudonymous public records, with identities held by the company and shown to owners on request (inferred).
8. **Real equity is the wedge.** Of the four wrappers, only an ordinary corporation or LLC sells plain legal ownership. A DUNA and a Cayman foundation company have no shareholders by design. MetaDAO's own docs say "There's no legal document saying that tokenholders own anything." Across Protocol moved from a token to C-corp equity in 2026. Cohold's "real shares plus a verifiable charter" sits in an open gap (inferred).
9. **Export to OCF, and mind its license.** OCF is the de facto cap table data standard. Fairmint's onchain protocol (OCP) uses it and now runs on Canton. The OCF license lets Cohold implement and export it with attribution. It forbids publishing a derivative of OCF as a competing technical spec.
10. **Do not build on covenants, and expect thin liquidity.** No Bitcoin soft fork (CTV, OP_CAT, CSFS) is close to activation. Regulated Bitcoin-native securities exist only offshore (Bitfinex Securities on Liquid). Permissionless raises mostly fail (Backable: 12 of 95 funded). Reg CF secondary liquidity is near zero. Cohold's verifiable record will matter more than any trading feature.

---

## Claim check

| # | Claim from the brief | Verdict | What the sources show | Source(s) |
|---|---|---|---|---|
| 1 | SEC staff joint statement on tokenized securities, Jan 28 2026: format does not change how securities law applies; issuer can make an onchain record its master securityholder file; transfer agent and recordkeeping obligations still apply. | **Partly confirmed.** Parts 1 and 2 confirmed. Part 3 not stated in those words. | Joint statement of Corporation Finance, Investment Management, and Trading and Markets, dated Jan. 28, 2026. It says the format or recording method "does not affect application of the federal securities laws". It describes a model where "the issuer (or its agent) maintains the master securityholder file on one or more crypto networks". I found no explicit transfer agent rule citation in the statement or in summaries (Katten, Sidley). That part follows from the "same law" principle (inferred). The Sept 2026 transfer agent proposal (section B) addresses it directly. | S1, S2, S3, S4 |
| 2 | Reg CF: $5M per rolling 12 months; only via SEC-registered funding portal or broker-dealer; investment limits for non-accredited; one-year resale restriction. Petition 4-914 to raise to $20M pending. SEC interpretation Feb 17 2026 on rolling cap. | **Confirmed.** | $5M cap and intermediary requirement confirmed. Non-accredited limits: if income or net worth is under $124,000, the greater of $2,500 or 5%; otherwise 10%, capped at $124,000. No limit for accredited investors. One-year resale restriction (not re-checked). Petition 4-914 asks for $20M indexed to inflation. Docketed July 13, 2026 (an earlier January 2026 submission was reported). 27 comments, latest Nov 18, 2026. No Commission action. Staff issued five Reg CF interpretations on Feb 17, 2026. One says the cap is measured on a rolling basis from each closing. | S5, S6, S7, S8, S9 |
| 3 | A 2026 comment letter says fewer than 1% of Reg CF issuers achieved meaningful secondary liquidity. | **Confirmed, with a caveat.** | The words are "less than 1%". They come from Sherwood Neiss of Crowdfund Capital Advisors, the same group behind petition 4-914. They appear in a written statement to the SEC's Small Business Capital Formation Advisory Committee and a letter to House Financial Services, reported Feb 2, 2026. It is an advocate's claim with no published method. | S10, S11 |
| 4 | SEC "Innovation Exemption" (Sept 17, 2026) covers only permissioned onchain trading of tokenized NMS stock. | **Confirmed.** | Order dated Sept 17, 2026. Covers only "Tokenized NMS Stock". Venues must be permissioned. Only AMM execution is covered. Symbol and volume caps apply. Expires Sept 17, 2031. Private company shares are outside it. | S12, S13, S14 |
| 5 | Proposed "Regulation Crypto Assets" (Aug 18, 2026) does not extend to tokenized securities. | **Confirmed.** | Proposed Aug 18, 2026 (File S7-2026-27; Federal Register Aug 21; comments were due Oct 20, 2026). Covers "covered investment contracts" whose only asset is a non-security crypto asset. Tokenized stocks, bonds and fund interests are excluded and must use existing paths. | S15, S16, S17 |
| 6 | CLARITY Act failed Senate cloture 49-50 on Sept 15, 2026. | **Confirmed.** | Cloture on the motion to proceed failed 49-50. Tillis switched to no so he could move to reconsider. That motion is pending. No second vote was found through mid-October 2026. | S18, S19, S20 |
| 7 | Figure: first SEC-registered offering of common equity issued and settled entirely on blockchain (Feb 18, 2026). | **Confirmed as Figure's own claim.** | Registration effective Feb 17, 2026. Priced Feb 18, 2026: 4,375,000 shares of Series A Blockchain Common Stock at $32, about $150M. Issued on Provenance through Figure's OPEN network and traded on Figure's ATS. "First" is the company's claim. I found no independent check. | S21, S22, S23 |
| 8 | Fairmint: SEC-registered transfer agent, ~$1.5B equity onchain, OCF and OCP, BitcoinFi Accelerator partnership (Apr 2026), Canton validator. | **Confirmed. The figures have since grown.** | Registered transfer agent since about Feb 2024 (press release; I could not find its TA-1 on EDGAR). $1.5B was the April 2026 figure. Its site now says "$1.6B+" and "180+ issuers and funds". BitcoinFi Accelerator partnership announced Apr 21, 2026 ($26M of cohort equity issued onchain). Joined Canton as a validator in June 2025. **Chains:** production OCP now runs on the **Canton Network** in Daml. The earlier open-source Solidity version (MIT license) targeted **Base** mainnet and Base Sepolia. See section A for OCF. | S24, S25, S26, S27, S28, S29 |
| 9 | MetaLeX cyberCORPs and cyberSAFEs; MetaDAO ownership coins (docs say an ownership coin is not a share); MetaDAO "Backable" (formerly futardio): 82 of 95 raises missed goal as of Oct 5 2026. | **Mostly confirmed. The "not a share" wording is not in MetaDAO's docs.** | MetaLeX documents cyberCORPs (an onchain business entity in a closed beta) and cyberSAFEs. MetaDAO's docs say "There's no legal document saying that tokenholders own anything." They also say the team "currently has the ability to override decision markets in extreme scenarios". The words "not a share" come from a third-party review (Solana Compass). Backable's raises page on Oct 5, 2026 listed 95 raises: 12 funded, 82 missed their goal, 1 pending. | S30, S31, S32, S33, S34 |
| 10 | Across Protocol token-to-equity swap into a US C-corp (2026). | **Confirmed.** | Proposed March 2026. Holders could swap ACX 1:1 for equity in Across, Inc. ("AcrossCo") or sell for USDC at $0.04375. The vote reportedly passed in early April. The exchange portal went live around mid-September 2026. Equity needs a 250,000 ACX minimum and KYC, and US applicants must be accredited. ACX will be deactivated on Jan 8, 2027. | S35, S36, S37 |
| 11 | Bitfinex Securities on Liquid. | **Confirmed.** | Tokenized bonds and notes on Liquid, regulated by El Salvador's CNAD (and AFSA in Kazakhstan for its AIFC entity). On Sept 1, 2026 it listed five notes tracking Bitcoin treasury company stock (Strategy, Metaplanet, H100, Capital B). These are Luxembourg securitization notes, not direct shares. It reports over $500M in listed assets. Access depends on jurisdiction. Bitfinex's main platform bars US persons. | S38, S39, S40 |
| 12 | Bitcoin covenants: CTV activation window Mar 30 2026 to Mar 30 2027 with ~0% miner signaling; status of OP_CAT, CSFS, any soft fork late 2026. | **Confirmed. Signaling data is from secondary sources.** | A CTV activation client was published in February 2026 with BIP 9 parameters: 90% threshold, window Mar 30, 2026 to Mar 30, 2027, minimum activation height around May 2027. Signaling was reported at 0% in May and October 2026. OP_CAT (BIP 347) is not deployed, and its Core PR is unmerged with no activation logic. CSFS (BIP 348) is paired with CTV and has no activation. The BIP-110 "reduced data" fork attempt failed on Aug 8, 2026 after two minority blocks. No soft fork is near activation. | S41, S42, S43, S44, S45 |

---

## A. Stock ledgers on distributed networks

### Delaware (DGCL)

- **§224, form of records.** Amended by SB 69, effective Aug 1, 2017. Corporate records "including its stock ledger" may be kept on "one or more electronic networks or databases (including one or more distributed electronic networks or databases)". They must convert to "clearly legible paper form within a reasonable time". For the stock ledger, the records must also (i) be usable to prepare the stockholder lists in §§219 and 220, (ii) record the information required by §§156, 159, 217(a) and 218, and (iii) record transfers of stock under UCC Article 8. (S46, S47, S48)
- **§219(c), definition of stock ledger.** The stock ledger is the record of stockholders of record, their holdings, and all issuances and transfers, kept under §224. It is "the only evidence" of who may examine the stockholder list or vote. (S48)
- **§219(a), stockholder list.** No later than the 10th day before a meeting, the corporation prepares a complete list of stockholders entitled to vote. It shows each holder's address and share count, and stockholders may examine it for a germane purpose. It may be provided electronically. (S48)
- **§158, uncertificated shares.** Shares are certificated unless "the board of directors ... may provide by resolution or resolutions that some or all" of any class or series are uncertificated. (S49)
- **§151(f), notice for uncertificated shares.** "Within a reasonable time after the issuance or transfer of uncertificated stock", the registered owner must receive a notice "in writing or by electronic transmission". It must contain what a certificate would show, including §202(a) transfer restrictions. (S49)
- **§202(a), transfer restrictions.** A restriction binds a holder only if it is noted conspicuously on the certificate or in the §151(f) notice, or the holder actually knew of it (not re-checked).
- **§116** (added 2022) lets corporate documents be signed and delivered electronically (not re-checked).

**What a Delaware corporation needs so that a signed onchain record is its stock ledger** (assembled from the above; the checklist itself is inferred):

1. A board resolution under §158 making some or all shares uncertificated.
2. A charter or bylaw provision, or a board resolution, saying the stock ledger is kept under §224 in the named system. The system should be described precisely: signing keys, anchoring, and the authoritative copy.
3. Ledger entries that carry each holder's **name and address** and share counts, plus every issuance and transfer. A key-only ledger fails §219(c).
4. The ability to produce the §219 voting list (alphabetical, with addresses and share counts) and §220 inspection extracts on demand.
5. Fields for partly paid shares (§156), transfers (§159), pledgors (§217(a)) and voting trusts (§218).
6. Transfers that follow Article 8. For uncertificated shares, the transfer happens when the **issuer registers it**. A key or token moving onchain does not move the share unless the company has made that onchain event its registration of transfer (inferred, Article 8 not re-checked).
7. A paper or PDF export of any slice, within a reasonable time.
8. A §151(f) notice to the holder after each issuance and transfer, with all legends (§202(a) restrictions, Rule 144 and Reg D, Reg S, Reg CF resale legends).

### Other states

- **Wyoming.** HB 185 (2019) created W.S. 17-16-605. References to shares and share certificates include a "certificate token". A secondary summary says the articles or bylaws can authorize tokenizing all shares. W.S. 17-16-625 bars bearer-form certificates. Wyoming also has the DAO LLC (W.S. 17-31) and the DUNA (W.S. 17-32). (S50, S51)
- **Texas.** SB 1859 (2019) expanded "electronic data system" in the Business Organizations Code to include a distributed electronic network or database, including blockchain. It covers the books and records of domestic entities and addresses uncertificated interests under Business and Commerce Code chapter 8. HB 3768 (2023) proposed further DLT provisions. I could not confirm that it was enacted. I did not confirm the current section numbers for the stock ledger. (S52, S53)
- **Nevada.** SB 163 (2019) added NRS 78.0297. A corporation may keep records, "including, without limitation, its stock ledger", on or by means of a blockchain. On request it must convert them to paper, but only the requested portion of a blockchain. There are parallel provisions for LLCs (NRS 86.138) and nonprofits (NRS 82.188). (S54, S55)

### OCF object model (for export)

OCF is maintained by the Open Cap Table Coalition. Latest stable release: v1.2.0 (Aug 2024). A v1.2.1-alpha.1 tag was cut Nov 28, 2026. I read the repository tree directly. (S56, S57)

- **Packaging.** One `OCFManifestFile` (issuer plus references) and typed JSON files: `StakeholdersFile`, `StockClassesFile`, `StockPlansFile`, `VestingTermsFile`, `ValuationsFile`, `StockLegendTemplatesFile`, `TransactionsFile`, `FinancingsFile`, `DocumentsFile`.
- **Core objects.** `Issuer`, `Stakeholder` (requires `name`, `stakeholder_type`; also relationships, status, contact info, tax IDs), `StockClass` (requires `name`, `class_type`, `default_id_prefix`, `initial_shares_authorized`, `votes_per_share`, `seniority`; also par value, price, conversion rights, liquidation preference and participation cap), `StockPlan`, `VestingTerms` (a DAG of vesting conditions in v1, with an ordered-statement v2 being phased in), `Valuation`, `StockLegendTemplate`, `Financing`, `Document`.
- **Transactions,** each typed by security family (stock, plan security, equity compensation, convertible, warrant):
  - Issuance, Transfer, Cancellation, Retraction, Acceptance, Conversion, Exercise, Release, Repurchase, Reissuance, Repricing.
  - Stock class actions: split, conversion ratio adjustment, authorized shares adjustment.
  - Issuer actions: authorized shares adjustment, stock consolidation.
  - Plan actions: pool adjustment, return to pool.
  - Vesting: VestingStart, VestingEvent, VestingAcceleration.
  - Stakeholder relationship and status change events.
- **Types** include `SecurityExemption` (the exemption each issuance relied on), conversion mechanisms (SAFE, note, ratio, valuation-based and others), and conversion triggers.
- **What OCF lacks for Cohold (inferred).** It has no native objects for governance charters, decision rights, ballots, or signatures and attestations. Cohold's charter and votes would sit beside an OCF export, not inside it.
- **License** (LICENSE.md, "Schema and Documentation License" v1.0.1, Apr 3, 2024). Free to copy and distribute OCF files with attribution. Copies of JSON Schema files must carry a `$comment` with the copyright and the original URL. Derivative works are allowed inside software and its docs if they include the notice. "Publication of derivative works of OCF Files for use as a technical specification is expressly prohibited." Sample code and JSON are Apache 2.0. GitHub shows the license as "NOASSERTION", not a standard SPDX license. **For Cohold:** exporting and importing OCF is fine. Do not publish a forked "Cohold OCF" schema as a spec (inferred from the text).

---

## B. Self-kept records and transfer agent registration

- **An issuer acting for itself is a transfer agent by definition.** The Exchange Act definition covers a person acting "on behalf of itself as an issuer". A Federal Register release states issuers acting as their own transfer agent are subject to the transfer agent rules. (S58)
- **Registration is tied to Section 12.** It is unlawful to perform transfer agent functions for a "qualifying security" without registering, and a qualifying security is "any security registered under Section 12". (S59) So a private company with no Section 12 class may keep its own ledger without registering. A software vendor whose issuer customers sign and control their own entries is a tool, not an agent (inferred). If Cohold itself registered transfers for issuers, it would be doing transfer agent work. It would still need no registration until a customer has a Section 12 class (inferred).
- **12(g) triggers registration of the class.** Total assets over $10M plus a class held of record by 2,000 persons, or by 500 who are not accredited (not re-checked). Each direct onchain holder counts as a record holder (inferred).
- **Reg CF holders can be excluded from the 12(g) count** under Rule 12g-6. The issuer must (1) be current in its annual reports under Rule 202, (2) have total assets of no more than $25 million, and (3) have "engaged a transfer agent registered pursuant to Section 17A(c)". If assets pass $25M there is a transition period of about two fiscal years. (S60) The $5M offering cap is separate. The transfer agent condition is what forces a registered agent.
- **Reg A Tier 2 has a parallel exclusion** in Rule 12g5-1(a)(7). It also requires a registered transfer agent (S61), plus current reports and a public float under $75M or revenue under $50M (not re-checked).
- **Once a class is registered under Section 12,** the company is a reporting company and its transfer agent must be registered. Proxy rules (Reg 14A) then apply to votes (not re-checked).
- **Pending: SEC transfer agent modernization** (proposed Sept 1, 2026; Release 34-106246; 91 FR 56946, Sept 4; comments closed Nov 3, 2026; I found no final rule). (S62, S63, S64, S65)
  - The master securityholder file must be electronic. A transfer agent "could use a blockchain or other DLT as its master securityholder file, or a component thereof".
  - It must keep "at all times exclusive control" over that file. The term is undefined, and the SEC asked about ledgers the agent does not exclusively control.
  - Only one recordkeeping transfer agent per issue.
  - A new Form TA-2 reports DLT use and names tokenization and DLT providers.
  - Rule 17ad-4 would be rescinded, removing small-agent exemptions.
  - Proposed Rule 17ad-31 would govern restrictive legends. Agents must "refrain from facilitating any unregistered securities transactions". A counsel-opinion safe harbor is included. Smart-contract transfer instructions would count as "items".
- **Meaning for Cohold (inferred).** In Phase 1 the issuer is the record keeper and Cohold is software. In Phase 2 a registered transfer agent becomes the sole writer for issuers using Reg CF or Reg A. Cohold's format should let that agent hold the only valid signing key and enforce legends at transfer time.

---

## C. Legal wrappers to present

Costs and timelines are rough. Most come from vendor pages or background knowledge. Get quotes.

| | C-corp or LLC with onchain cap table | Wyoming DUNA | Marshall Islands DAO LLC | Cayman foundation company (MetaLeX BORG style) |
|---|---|---|---|---|
| **What it is** | Ordinary Delaware (or Wyoming, Texas, Nevada) corporation or LLC. The signed onchain record is its stock ledger or unit register. | Unincorporated nonprofit association with 100 or more members joined for a common nonprofit purpose. W.S. 17-32, effective July 1, 2024. SF 22 (2026) amends it from July 1, 2026. (S66, S67) | LLC under the RMI DAO Act 2022 (amended 2023). Can be for-profit or non-profit. Registered through MIDAO. MetaDAO LLC is one. (S68, S69) | Cayman foundation company (2017 law). No members or shareholders. Run by directors, a secretary and optional supervisors. Bylaws can hardwire DAO oversight. (S70, S71) |
| **Who it suits** | Founders who want to sell real shares and plan for Reg D, CF or A, and for acquirers, banks and VCs. | Large token communities (protocols) that need a legal person for contracts, taxes and liability, not an investment vehicle. | Token projects that want a single entity governed onchain, often offshore. | Token projects and foundations with treasuries and DAO governance, usually ones that issued a token and want legal shielding. |
| **Can it sell real equity to investors?** | **Yes.** Shares or LLC units are securities and need an exemption or registration. | **No, by design.** Members are not owners. Profits cannot be distributed to members beyond reasonable pay for services (inferred from statute summaries). | **Partly.** A for-profit DAO LLC has membership interests that can carry economic rights. Selling them to US persons is still a US securities offering (inferred). MetaDAO's ownership-coin model avoids a legal ownership document. Non-profit DAO LLC interests are governance-only. | **No.** There are no shareholders. Funders get tokens or contractual rights, not ownership. |
| **Tax gist** | C-corp: 21% federal entity tax, no K-1s, QSBS may apply (not re-checked). LLC: pass-through with K-1s to every member. That gets painful with many small holders, and freely tradable units risk "publicly traded partnership" status (taxed as a corporation) (not re-checked). | Commentary says taxed as a corporation (21% federal), with no pass-through to members. The statute text was not confirmed. Unclear for non-US members. (S72) | Reported 3% gross revenue tax on for-profit DAO LLCs (excludes capital gains and dividends). Non-profit: no RMI tax. US members still owe US tax. (S73) | No Cayman income or capital gains tax. Home-country rules for contributors still apply. CARF crypto reporting is coming. (S71, S74) |
| **Liability gist** | Limited liability for shareholders or members. Standard and well tested. | Limited liability for members is the main point of the statute. Untested in court (inferred). | Limited liability under the LLC law. Recognition in US courts is untested (inferred). | Separate legal person. Directors and supervisors owe duties. Well understood in Cayman law. |
| **Cost and time to form** | Delaware: days and a few hundred dollars to file, plus registered agent and franchise tax (minimum $175 or $400 plus a $50 report fee) (not re-checked). Lawyer-drafted docs typically cost thousands. | Low filing cost. Needs 100 or more real members, so it only fits existing communities. Practical setup is counsel-driven (not re-checked). | About 1 to 2 weeks through MIDAO or an approved agent, per a law-firm page. I found no reliable fee schedule. | Government fee about US$610 (vendor-reported). The real cost is service providers: registered office, secretary, director and supervisor retainers. Commonly tens of thousands of dollars a year (not re-checked). Weeks to form. |

Takeaway (inferred): Cohold's promise of real legal ownership maps to the first column. The other three are worth presenting so users understand why their tokens are not shares.

---

## D. Exemptions as of late 2026

**Reg D, Rule 506 (not re-checked unless cited).**
- 506(b): no general solicitation. Unlimited accredited investors plus up to 35 sophisticated non-accredited ones, who must get disclosure.
- 506(c): general solicitation allowed. Every buyer must be accredited, and the issuer must take reasonable steps to verify that.
- Both: no dollar cap, Form D within 15 days of first sale, bad actor disqualification, state notice filings only. Securities are restricted under Rule 144.
- **March 12, 2025 staff no-action letter (Latham & Watkins).** A high minimum investment can count as a reasonable verification step:
  - $200,000 for natural persons.
  - $1,000,000 for entities accredited under an asset test. Entities accredited because all owners are accredited follow a separate rule.
  - Each buyer must give written representations that they are accredited and that the investment is not third-party financed for this purpose.
  - The issuer must have no actual knowledge to the contrary.
  - CDI 256.35 was updated at the same time.
  - It is staff guidance, not a rule. (S75, S76)
- **2026 accredited investor developments.**
  - On Sept 30, 2026 the SEC published notices on six possible credential-based paths to accredited status under Rule 501(a)(10). Comments run to about Dec 4, 2026.
  - It also proposed amending the Advisers Act "qualified client" definition to match the accredited investor test.
  - Nothing is effective yet. (S77, S78)

**Reg CF.** See claim 2.
- $5M per rolling 12 months, only through a registered funding portal or broker-dealer.
- Non-accredited limits apply; accredited investors have none.
- One-year resale restriction (except transfers to the issuer, accredited investors, family, or in a registered offering) (not re-checked).
- Annual Form C-AR reports.
- Financial statement tiers: certified, reviewed or audited depending on size (not re-checked).
- The $20M petition is pending. (S5, S6, S7, S8)

**Reg A.**
- Tier 1: up to $20M. Tier 2: up to $75M per 12 months. The limits were raised in 2020 and I found no 2026 change. (S79)
- Tier 2: non-accredited buyers are limited to 10% of the greater of income or net worth unless the securities are listed. Audited financials and ongoing reports (1-K, 1-SA, 1-U) are required. State registration is preempted.
- Tier 1: state review applies (not re-checked).

**Reg S (not re-checked).**
- Covers offers and sales in "offshore transactions" with no "directed selling efforts" in the US.
- Equity of a non-reporting US issuer falls in Category 3:
  - one-year distribution compliance period
  - buyer certification of non-US status
  - legends
  - the issuer must be required, by contract or its bylaws or charter, to refuse to register transfers not made under Reg S.
- Equity of US issuers sold under Reg S is "restricted" under Rule 144.
- **For Cohold (inferred):** charter-enforced transfer rules are a natural way to meet the "refuse to register" condition.

**Not available for equity.** Proposed Reg Crypto Assets (claim 5) and the Innovation Exemption (claim 4).

---

## E. What needs registration, and what Phase 1 can safely do

**Activities that trigger registration** (statutory text not re-checked unless cited):

- **Funding portal** (Exchange Act §3(a)(80)). This is an intermediary for Reg CF offerings only. It may not offer investment advice or recommendations, solicit purchases, pay people for solicitation or based on sales, or hold, manage, possess or handle investor funds or securities. FINRA confirms the funds prohibition in Rule 300(c)(2)(iv). (S80) Any platform that is the intermediary in a Reg CF offering must be a registered portal or broker-dealer and a FINRA member.
- **Broker-dealer** ("effecting transactions in securities for the account of others"). The usual signs are:
  - transaction-based compensation, such as success fees or a percentage of the amount raised
  - soliciting or recruiting investors
  - negotiating terms
  - handling funds or securities
  - advising on the merits of a deal
  - matching specific investors to specific deals.

  The SEC's 2020 "finder" exemption proposal was never adopted, and I found no 2026 revival. (S81)
- **Exchange or ATS.** Bringing together buyers' and sellers' orders with non-discretionary methods (Rule 3b-16). Older staff letters allowed issuer-run passive bulletin boards with no fees, no negotiation and no funds handling (not re-checked).
- **Investment adviser.** Advice about specific securities for compensation.
- **Transfer agent.** See section B. Registration is needed only for Section 12 securities.

**Phase 1: safe to do (inferred, with counsel to confirm):**
- Charter authoring, signing and publication.
- Cap table and stock ledger tooling that the issuer controls and signs.
- §151(f) notices and §219 lists.
- Vesting schedules and records.
- Share-weighted votes, written consents and proxies among existing owners.
- An independent verifier.
- OCF import and export.
- Flat SaaS pricing.

**Phase 1: avoid (inferred):**
- Showing "this company is raising" pages or collecting expressions of interest.
- Any directory that matches investors to companies.
- Fees tied to amounts raised or transferred.
- Rating or recommending deals.
- Touching funds or keys.
- Matching secondary buyers and sellers.
- Acting as the registrar of transfers for issuers that rely on Rule 12g-6 or Rule 12g5-1.

**Phase 2: wait for a registered partner:**
- Reg CF raises (portal or broker-dealer partner).
- Any success-fee model (broker-dealer).
- Secondary trading (ATS).
- Issuers that need a registered transfer agent (transfer agent partner such as Fairmint, or registration).
- Reg D 506(c) can be issuer-run without an intermediary if Cohold only provides tools. Avoid transaction-based pay (inferred).

---

## F. Shareholder voting rules (Delaware)

- **Secrecy.** The DGCL has no general secret-ballot or confidentiality rule. §211(e): director elections at meetings are by written ballot unless the charter says otherwise. The board can allow electronic ballots that show the holder authorized them. (S48) Confidential voting is optional and set by bylaws or policy (inferred).
- **Written consent (§228).** Unless the charter forbids it, stockholders may act "without prior notice and without a vote" when holders of the minimum votes needed sign and deliver consents. If the action is less than unanimous, the corporation must promptly notify the stockholders who did not consent. (S48) Consents identify the signer by nature, so open records are the private-company norm (inferred).
- **Proxies (§212).** A proxy may be granted by "electronic transmission" that shows the holder authorized it. It lasts no more than 3 years unless it says otherwise. (S48)
- **Record dates (§213).** For a meeting, "not more than 60 nor less than 10 days" before it, and not before the board's resolution. (S48) For consents, no more than 10 days after the board resolution. For other actions, no more than 60 days before (not re-checked).
- **Lists and inspection (§§219, 220).** The voting list must be open to stockholders for a germane purpose for 10 days before a meeting. (S48) §220 gives broader inspection rights for a proper purpose (not re-checked).
- **Federal proxy rules** apply only to Section 12 registrants (not re-checked).
- **For Cohold (inferred).**
  - Open ballots are lawful and match private-company practice. Default to open among owners.
  - Offer a confidential-ballot option in the charter template.
  - Public verifiability can use pseudonymous IDs plus share weights. Identities stay with the company and are available to owners in line with §219 and §220.
  - Build in the §213 record-date windows and the §228(e) prompt notice.

---

## G. Notable 2026 events

| Date (2026) | Event | Relevance | Source |
|---|---|---|---|
| Jan 14 | Figure launches OPEN on the Provenance blockchain. BitGo provides custody and Keplr self-custody was added in February. | Issuer-native onchain equity for a public company. | S22 |
| Jan 28 | SEC staff statement on tokenized securities. | Same law. Integrated and notification models. | S1 |
| Feb 17 to 18 | Figure's registered blockchain-native common stock offering. Five Reg CF interpretations issued. | See claims 2 and 7. | S9, S21 |
| Mar 17 | Joint SEC and CFTC interpretive release: five-category token taxonomy. BTC and ETH are digital commodities. Replaces the 2019 framework. | Tokens are not shares. Equity stays equity. | S82 |
| Mar 18 | SEC approves Nasdaq rule to trade tokenized securities, tied to DTC's tokenization pilot (no-action letter Dec 11, 2025). | Public markets only. | S83, S84 |
| Mar to Sept | Across moves from a DAO token to C-corp equity. | Token-to-equity demand is real. US equity limited to accredited investors. | S35, S36, S37 |
| Apr 21 | Fairmint and BitcoinFi Accelerator: $26M of cohort equity issued onchain. | Closest competitor in the Bitcoin startup niche. | S26 |
| May 5 | Republic launches tokenized Animoca Brands equity on Solana. INX ATS trading, BitGo custody. | Private company shares tokenized by a registered platform. | S85 |
| Jun 15 | Ventuals (synthetic pre-IPO markets on Hyperliquid) shuts down. Tokenized SpaceX pre-IPO products issue refunds after failing to get real shares. | "Exposure" products without real shares fail. | S86, S87 |
| Aug 8 | BIP-110 fork attempt fails. | Soft forks are stuck. | S45 |
| Aug 10 to 14 | SEC charges pre-IPO fund sellers (Adit Ventures; Spaventa) over fraud and unregistered offerings. | Enforcement focus on retail access to private shares. | S88 |
| Aug 18 | Reg Crypto Assets proposed. | Not for equity. | S15 |
| Sept 1 | Transfer agent modernization proposed. Bitfinex Securities lists five Bitcoin-treasury stock notes on Liquid. | Section B. Bitcoin-native securities remain offshore. | S62, S39 |
| Sept 15 | CLARITY cloture fails, 49-50. | No federal market structure law. | S18 |
| Sept 17 | Innovation Exemption issued. | NMS stock only. | S12 |
| Sept 30 | Accredited investor credential notices. | Could widen the 506(c) audience later. | S77 |
| Oct 5 | Backable (formerly futardio) rename. 82 of 95 raises missed their goal. | Low success rates for permissionless raises. | S34 |
| Oct 6 | Ondo Private Markets: tokenized notes tied to private company share value. | Exposure, not ownership. | S89 |
| Oct 28 | Fairmint launches onchain transfer agent services on Canton. | Registered agent with an onchain register. Possible Phase 2 partner. | S27, S28 |

**Bitcoin-native equity rails (late 2026).**
- **Liquid** hosts regulated securities (Bitfinex Securities, offshore regulators). (S38, S39)
- **RGB** went live on mainnet in July 2025. USDT on RGB was "anticipated" for 2026, and I could not confirm it launched. (S90)
- **Taproot Assets** reached v0.8 in June 2026. A non-English source says USDT went live on Lightning in March 2026; I could not confirm that. (S91)
- **I found no US-regulated issuance of company shares on RGB, Taproot Assets or Liquid.** Cohold's model (signed records anchored to Bitcoin, no token as the share) does not depend on any of these rails (inferred).

---

## Sources

Dates are publication dates where known. All were accessed 2026-12-01.

- S1. SEC, Statement on Tokenized Securities (Corp Fin, IM, T&M), Jan 28, 2026. https://www.sec.gov/newsroom/speeches-statements/corp-fin-statement-tokenized-securities-012826
- S2. Sidley, "SEC Staff Unveils a Playbook for Tokenized Securities", Jan 2026. https://www.sidley.com/en/insights/newsupdates/2026/01/sec-staff-unveils-a-playbook-for-tokenized-securities
- S3. Katten, "SEC Issues Guidance on Tokenized Securities", 2026. https://katten.com/insights/advisories/sec-issues-guidance-on-tokenized-securities
- S4. Dechert, "SEC Staff Maps Tokenization Models", Feb 2026. https://www.dechert.com/knowledge/onpoint/2026/2/sec-staff-maps-tokenization-models--tokenized-securities-are-sti.html
- S5. SEC, Regulation Crowdfunding Guidance for Issuers (investment limits). https://www.sec.gov/resources-small-businesses/regulation-crowdfunding-guidance-issuers
- S6. Investor.gov, Updated Investor Bulletin: Crowdfunding Investment Limits. https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-53
- S7. SEC, Comments on Rulemaking Petition 4-914 (27 comments, latest Nov 18, 2026). https://www.sec.gov/rules-regulations/public-comments/4-914
- S8. SEC, Petition 4-914 and supplements, 2026. https://www.sec.gov/files/rules/petitions/2026/petn4-914.pdf
- S9. Crowdfund Insider, "SEC Updates Crowdfunding Guidance on Platform Switches, Caps and Issuer Filings", Feb 23, 2026 (C&DIs dated Feb 17, 2026). https://www.crowdfundinsider.com/2026/02/263191-sec-updates-crowdfunding-guidance-on-platform-switches-caps-and-issuer-filings/
- S10. Crowdfund Insider, "Crowdfund Capital Advisors: Founder Tells SEC, Congress to Improve Secondary Markets", Feb 2, 2026. https://www.crowdfundinsider.com/?p=259498
- S11. SBCFAC written testimony on secondary markets (CCA), Feb 2026. https://www.crowdfundinsider.com/wp-content/uploads/2026/02/SBCFAC_Written_Testimony_Secondary_Markets.pdf
- S12. Harvard Law School Forum, "SEC Issues 'Innovation Exemption' for Tokenized Securities", Sept 25, 2026. https://corpgov.law.harvard.edu/2026/09/25/sec-issues-innovation-exemption-for-tokenized-securities/
- S13. Greenberg Traurig, "SEC Issues Innovation Exemption for On-Chain Trading of Tokenized NMS Stocks", Sept 2026. https://www.gtlaw.com/en/insights/2026/9/sec-issues-innovation-exemption-for-on-chain-trading-of-tokenized-nms-stocks
- S14. CLS Blue Sky, "Cahill Discusses SEC's Innovation Exemption", Oct 7, 2026. https://clsbluesky.law.columbia.edu/2026/10/07/cahill-discusses-secs-innovation-exemption-for-tokenized-stock-trading/
- S15. SEC, Proposed Rule S7-2026-27 (Regulation Crypto Assets), Aug 2026. https://sec.gov/rules-regulations/2026/08/s7-2026-27
- S16. White & Case, "SEC Proposes 'Regulation Crypto Assets' Rulemaking", Aug 2026. https://www.whitecase.com/insight-alert/sec-proposes-regulation-crypto-assets-rulemaking
- S17. DLA Piper, "SEC Proposes Regulation Crypto Assets", Sept 2026. https://www.dlapiper.com/en/insights/publications/2026/09/sec-proposes-regulation-crypto-assets
- S18. Axios, "Crypto's Clarity Act fails to advance in Senate", Sept 15, 2026. https://www.axios.com/2026/09/15/clarity-act-senate-no
- S19. The Defiant, "Senate Blocks CLARITY Act 49-50", Sept 2026. https://thedefiant.io/news/regulation/senate-blocks-clarity-act-49-50-with-no-democratic-votes-to-proceed
- S20. DLA Piper, "Senate fails to advance the CLARITY Act: Top points", Sept 2026. https://www.dlapiper.com/en/insights/publications/2026/09/senate-fails-to-advance-the-clarity-act
- S21. GlobeNewswire, "Figure Technology Solutions Announces Pricing and Upsizing ... Blockchain Native Common Stock", Feb 18, 2026. https://www.globenewswire.com/news-release/2026/02/18/3240027/0/en/Figure-Technology-Solutions-Announces-Pricing-and-Upsizing-of-Offering-of-Class-A-Common-Stock-and-Blockchain-Native-Common-Stock.html
- S22. GlobeNewswire, "Figure Announces the On-chain Public Equity Network (OPEN) Running on Provenance Blockchain", Jan 14, 2026. https://www.globenewswire.com/news-release/2026/01/14/3218838/0/en/Figure-Announces-the-On-chain-Public-Equity-Network-OPEN-Running-on-Provenance-Blockchain.html
- S23. Davis Polk, "Figure Technology Solutions first blockchain-native common equity offering registered with the SEC", 2026. https://www.davispolk.com/experience/figure-technology-solutions-first-blockchain-native-common-equity-offering-registered
- S24. Fairmint, Onchain Transfer Agent Services page ("$1.6B+", "180+ issuers and funds", Canton). https://www.fairmint.com/onchain-transfer-agent/
- S25. Fairmint, Open Cap Table Protocol page (Canton SDK; OCP as onchain extension of OCF). https://www.fairmint.com/open-cap-table-protocol/
- S26. Press release copy, "Fairmint Partners with BitcoinFi Accelerator to Bring $26M in Startup Funding Equity Natively Onchain", Apr 21, 2026. https://lifestyle.mmminimal.com/?p=618179
- S27. GlobeNewswire, "Fairmint Introduces Its Onchain Transfer Agent Services", Oct 28, 2026 (title and date from search; page blocked fetch). https://www.globenewswire.com/news-release/2026/10/28/3390099/0/en/fairmint-introduces-its-onchain-transfer-agent-services-putting-the-official-shareholder-record-at-the-center-of-tokenized-equity.html
- S28. Fairmint press, "Fairmint Joins Goldman Sachs, J.P. Morgan and BNY Mellon in Canton Network's Institutional Blockchain Ecosystem", Jun 25, 2025. https://fairmint-press.pages.dev/press/fairmint-joins-goldman-sachs-j-p-morgan-and-bny-mellon-in-canton-networks-institutional-blockchain-ecosystem/
- S29. GitHub, Fairmint/open-captable-protocol (MIT; EVM, chain config lists Base mainnet and Base Sepolia, last push Jan 6, 2026) and Fairmint/open-captable-protocol-daml (Apache-2.0; Canton). Read via GitHub API. https://github.com/Fairmint/open-captable-protocol and https://github.com/Fairmint/open-captable-protocol-daml . Fairmint TA registration: PR Newswire, "Fairmint Achieves Milestone as Newly SEC-Registered Transfer Agent", Feb 2024. https://www.prnewswire.com/news-releases/fairmint-achieves-milestone-as-newly-sec-registered-transfer-agent-302052346.html
- S30. MetaLeX docs, "What is a cyberCORP". https://metalex-docs.vercel.app/cybercorps/what-is-a-cyberCORP
- S31. MetaLeX Substack, "MetaLeX's cyberSAFE: fund your company". https://metalex.substack.com/p/metalexs-cybersafe-fund-your-company
- S32. MetaDAO docs, "Ownership Coins" (quotes on no legal document and team override). https://docs.metadao.fi/benefits/ownership-coins
- S33. Solana Compass, MetaDAO project review ("an ownership coin is not a share"). https://solanacompass.com/projects/metadao
- S34. Solana Compass, "MetaDAO Backable: Futardio Renamed as Permissionless Solana Fundraising Platform" (95 raises, 12 funded, 82 missed, as of Oct 5, 2026). https://solanacompass.com/news/metadao-renames-futardio-as-backable-its-permissionless-fundraising-platform-on-solana
- S35. The Block, "Paradigm-backed Across Protocol explores letting ACX holders exchange tokens for equity", Mar 11, 2026. https://www.theblock.co/news/business/2026-03-11-paradigm-backed-across-protocol-acx-token-equity-exchange-393192
- S36. Across Protocol on X, exchange portal live (around Sept 2026). https://x.com/AcrossProtocol/status/2100662824460849498
- S37. KuCoin News, "Across Protocol Launches Token Redemption Portal; ACX to Be Deactivated on January 8, 2027", 2026. https://www.kucoin.com/news/flash/across-protocol-launches-token-redemption-portal-acx-to-deactivate-on-jan-8-2027
- S38. Bitfinex blog, "Bitfinex Securities 2025 Year in Review", Dec 24, 2025. https://blog.bitfinex.com/bitfinex-securities/bitfinex-securities-2025-year-in-review-expanding-access-to-global-capital-markets/
- S39. crypto.news, "Bitfinex Securities lists 5 tokenized Bitcoin treasury notes", Sept 2, 2026. https://crypto.news/bitfinex-securities-lists-5-tokenized-bitcoin-treasury/
- S40. Cointelegraph, "Bitfinex relaunches tokenized bond program on Bitcoin's Liquid Network", 2026. https://cointelegraph.com/news/bitfinex-relaunches-tokenized-bond-program-on-bitcoin-s-liquid-network
- S41. Delving Bitcoin, "BIP 119 CTV activation client", Feb 2026. https://delvingbitcoin.org/t/bip-119-ctv-activation-client/2242
- S42. Spark, "The Great Script Restoration" (signaling 0%, around Oct 2026). https://www.spark.money/research/bitcoin-covenant-great-script-restoration
- S43. BIP 347 (OP_CAT). https://github.com/bitcoin/bips/blob/master/bip-0347.mediawiki
- S44. Spark, "OP_CAT and the Great Covenant Debate". https://www.spark.money/research/bitcoin-op-cat-covenant-debate
- S45. Bitcoin Magazine, "BIP110 stalls, Bitcoin miners do not follow", Aug 2026. https://bitcoinmagazine.com/news/bip110-stalls-bitcoin-miners-do-not-follow
- S46. Harvard Law School Forum, "Delaware Law Amendments and the Maintenance of Corporate Records via Blockchain", May 1, 2017. https://corpgov.law.harvard.edu/2017/05/01/delaware-law-amendments-and-the-maintenance-of-corporate-records-via-blockchain/
- S47. Proskauer, "Delaware Authorizes Stocks on Blockchain", Aug 2, 2017. https://newmedialaw.proskauer.com/2017/08/02/delaware-authorizes-stocks-on-blockchain/
- S48. Delaware Code, Title 8, Chapter 1, Subchapter VII (§§211 to 231). https://delcode.delaware.gov/title8/c001/sc07/index.html
- S49. Delaware Code, Title 8, Chapter 1, Subchapter V (§§151 to 174). https://delcode.delaware.gov/title8/c001/sc05/index.html
- S50. Wyoming HB 0185 (2019), enrolled. https://www.wyoleg.gov/2019/Enroll/HB0185.pdf
- S51. Justia, W.S. 17-16-625 (2021). https://law.justia.com/codes/wyoming/2021/title-17/chapter-16/article-6/section-17-16-625/
- S52. Texas SB 1859 (86R, 2019), enrolled text and analysis. https://capitol.texas.gov/tlodocs/86R/billtext/html/SB01859F.htm
- S53. Texas HB 3768 (88R, 2023), engrossed. https://capitol.texas.gov/tlodocs/88R/billtext/html/HB03768E.htm
- S54. Nevada SB 163 (2019), enrolled. https://archive.leg.state.nv.us/Session/80th2019/Bills/SB/SB163_EN.pdf
- S55. Justia, NRS 78.0297 (2021). https://law.justia.com/codes/nevada/2021/chapter-78/statute-78-0297/
- S56. GitHub, Open-Cap-Table-Coalition/Open-Cap-Format-OCF (schema tree, releases v1.2.0 Aug 21, 2024 and v1.2.1-alpha.1 Nov 28, 2026). Read via GitHub API. https://github.com/Open-Cap-Table-Coalition/Open-Cap-Format-OCF
- S57. OCF LICENSE.md, "Schema and Documentation License" v1.0.1, Apr 3, 2024. https://github.com/Open-Cap-Table-Coalition/Open-Cap-Format-OCF/blob/main/LICENSE.md
- S58. Federal Register, transfer agent release noting that issuers acting as their own transfer agent are covered (69 FR 32786). https://www.govinfo.gov/link/fr/69/32786
- S59. SEC, Transfer Agents (registration and "qualifying security"). https://www.sec.gov/divisions/marketreg/mrtransfer
- S60. 17 CFR 240.12g-6 (Cornell LII). https://www.law.cornell.edu/cfr/text/17/240.12g-6
- S61. SEC, Regulation A amendments small entity compliance guide (registered transfer agent condition). https://www.sec.gov/files/regulation-a-amendments-secg.shtml
- S62. Federal Register, "Transfer Agent Rules", Sept 4, 2026 (2026-18190). https://www.federalregister.gov/documents/2026/09/04/2026-18190/transfer-agent-rules
- S63. WilmerHale, "The SEC's Transfer Agent Modernization Proposal: Implications for Onchain Recordkeeping", Sept 30, 2026. https://www.wilmerhale.com/en/insights/client-alerts/20260930-the-secs-transfer-agent-modernization-proposal-implications-for-onchain-recordkeeping
- S64. Skadden, "SEC Proposes Modernization of Transfer Agent Rules", Sept 2026. https://www.skadden.com/insights/publications/2026/09/sec-proposes-modernization-of-transfer-agent-rules
- S65. Jones Day, "Recordkeeping in the Blockchain Era", Sept 2026. https://www.jonesday.com/en/insights/2026/09/recordkeeping-in-the-blockchain-era-sec-proposes-overhaul-to-the-transfer-agent-rules
- S66. Wyoming SF 0050 (2024), enrolled (DUNA Act). https://www.wyoleg.gov/2024/Enroll/SF0050.pdf
- S67. Wyoming SF 0022 (2026), enrolled (DUNA amendments). https://www.wyoleg.gov/2026/Enroll/SF0022.pdf
- S68. Galaxy Research, "Ownership Coins, Futarchy, MetaDAO". https://www.galaxy.com/insights/research/ownership-coins-futarchy-metadao-dao-governance-proph3t
- S69. Blockworks, MetaDAO token transparency filing (MetaDAO LLC, Marshall Islands DAO LLC). https://blockworks.com/token-transparency/filing/metadao
- S70. MetaLeX docs, BORG legal approach (Cayman foundation companies). https://metalex-docs.vercel.app/borg/legal-approach
- S71. Mourant, "Cayman Islands foundation companies: the ideal vehicle for DAOs and crypto trading", 2024. https://www.mourant.com/updates/cayman-islands-foundation-companies-the-ideal-vehicle-for-daos-and-crypto-trading/
- S72. a16z crypto, "The DUNA: An Oasis for DAOs", 2024. https://a16zcrypto.com/posts/article/duna-for-daos
- S73. Blockworks, "The Marshall Islands Wants Money-making DAOs To Call It Home". https://blockworks.co/news/the-marshall-islands-wants-money-making-daos-to-call-it-home
- S74. Cointelegraph, "Cayman Islands Web3 foundation companies" (registrations up, CARF coming). https://cointelegraph.com/news/cayman-islands-web3-foundation-companies
- S75. SEC, Latham & Watkins no-action letter (Rule 506(c)), Mar 12, 2025. https://www.sec.gov/rules-regulations/no-action-interpretive-exemptive-letters/division-corporation-finance-no-action/latham-watkins-503c-031225
- S76. Orrick, "SEC Issues Guidance on Use of Minimum Investment Amounts for Verifying Accredited Investor Status", Mar 2025. https://www.orrick.com/en/Insights/2025/03/SEC-Issues-Guidance-on-Use-of-Minimum-Investment-Amounts-for-Verifying-Accredited-Investor-Status
- S77. MoFo, "SEC Seeks Comment on New Pathways to Accredited Investor Status", Oct 1, 2026. https://www.mofo.com/resources/insights/261001-sec-seeks-comment-new-pathways
- S78. Mayer Brown, "Proposed Expansions to the Accredited Investor Definition for Natural Persons", Oct 2, 2026. https://www.mayerbrown.com/en/insights/publications/2026/10/proposed-expansions-to-the-accredited-investor-definition-for-natural-persons
- S79. Goodwin, "It Is Time to Revisit Regulation A", Nov 2025. https://www.goodwinlaw.com/en/insights/publications/2025/11/alerts-realestate-it-is-time-to-revisit-regulation-a
- S80. FINRA, 2025 Annual Regulatory Oversight Report, Crowdfunding Offerings. https://www.finra.org/rules-guidance/guidance/reports/2025-finra-annual-regulatory-oversight-report/crowdfunding-offerings
- S81. SEC press release 2020-248, proposed finder exemption, Oct 7, 2020. https://www.sec.gov/news/press-release/2020-248
- S82. SEC press release 2026-30, "SEC Clarifies Application of Federal Securities Laws to Crypto Assets", Mar 17, 2026. https://www.sec.gov/newsroom/press-releases/2026-30-sec-clarifies-application-federal-securities-laws-crypto-assets
- S83. The Block, "SEC approves Nasdaq tokenized equities trading pilot", Mar 18, 2026. https://www.theblock.co/news/regulation/2026-03-18-sec-approves-nasdaq-tokenized-equities-trading-pilot-394238
- S84. Mayer Brown, "SEC Staff No-Action Relief for DTC Pilot", Dec 29, 2025. https://www.mayerbrown.com/en/insights/publications/2025/12/sec-staff-no-action-relief-for-dtc-pilot-program-provides-a-pathway-for-tokenized-securities
- S85. Republic, Animoca Brands tokenization announcement, May 5, 2026. https://republic.com/blog/republic-updates/animoca-tokenization
- S86. AMBCrypto, "Ventuals shuts down after processing $650M in tokenized private-market trading", Jun 2026. https://ambcrypto.com/ventuals-shuts-down-after-processing-650m-in-tokenized-private-market-trading/
- S87. Cointelegraph, "Tokenized SpaceX shares, xStocks refunds", 2026. https://cointelegraph.com/learn/tokenized-spacex-shares-xstocks-refunds
- S88. SEC litigation release LR-26611 (Spaventa), Aug 2026, and Cooley, "SEC Eyes Pre-IPO Share Sales", Sept 2, 2026. https://www.sec.gov/enforcement-litigation/litigation-releases/lr-26611 and https://sle.cooley.com/2026/09/02/sec-eyes-pre-ipo-share-sales-as-private-market-retail-access-expands/
- S89. The Block, "Ondo launches onchain private-company exposure, starting with AI", Oct 6, 2026. https://theblock.co/news/business/2026-10-06-ondo-launches-onchain-private-company-exposure-starting-with-ai-417762
- S90. Cointelegraph, "RGB protocol launches on Bitcoin", Jul 2025; Bitfinex blog, "Will USDt-on-RGB accelerate RGB adoption?". https://cointelegraph.com/news/rgb-protocol-launches-on-bitcoin-enables-tokenized-usdt-and-nfts and https://blog.bitfinex.com/?p=37409
- S91. Crypto Briefing, "Lightning Labs explains how Wavelength VTXOs carry Taproot Assets", 2026. https://cryptobriefing.com/lightning-labs-wavelength-vtxos-taproot-assets/

### Could not confirm

- The exact SEC wording on transfer agent obligations in the Jan 28, 2026 statement. Part 3 of claim 1 is inferred.
- Whether the Across vote outcome is confirmed by a primary source (aggregator only). Whether a small-holder SPV route survived into the live portal.
- Fairmint's TA-1 file number on EDGAR (registration is reported in press releases).
- Fee schedules for MIDAO (Marshall Islands) and Cayman foundation formation. Federal tax treatment of a DUNA in the statute itself.
- Current Texas section numbers for blockchain stock ledgers. Whether HB 3768 (2023) was enacted.
- Any SEC final action on petition 4-914 or the transfer agent proposal (none found).
- USDT going live on RGB, or on Lightning via Taproot Assets.
