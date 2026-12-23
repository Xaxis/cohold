# Architecture

How Cohold fits together, as of 2026-12-01 (Phase 1, commit a74ae02). Why things are the way they
are is in `docs/DECISIONS.md`; what can go wrong is in `docs/THREAT_MODEL.md`.

## 1. In one paragraph

A venture is a chain of signed records. Each record is canonical JSON; its id is the SHA-256 of its
bytes. Each signature is an OC Stamp envelope (BIP-322, by a Bitcoin key) over those bytes, and a
digest of each signature is timestamped on Bitcoin through OpenTimestamps. A pure function, the
fold, turns the records into the venture's state at any block height: cap table, vesting, founder
seats, votes. The same fold runs on the server, in the visitor's browser and in a command-line
verifier, and all three print the same state root. Cohold's server stores records exactly as
signed, collects signatures, submits anchors and serves the bundle anyone can verify. It never
holds a private key.

## 2. Packages

| Path | What it is | Depends on |
|---|---|---|
| `protocol/` | The rules. Record types, canonical bytes, signing and checking stamps, bundle verification, the fold, vesting, who must sign what, charter explanations and lint. Pure TypeScript: no I/O, no clock. | `@noble/hashes`, `@orangecheck/bip322`, `@orangecheck/stamp-core`, `@orangecheck/stamp-ots` |
| `verify/` | `cohold-verify` (`verify/cli.ts`): downloads or reads a bundle, checks every signature and proof, folds, prints the state. Uses only `@cohold/protocol`. | `protocol/` |
| `web/` | The app at cohold.space. Next.js 16 on Node 24, server components plus a few client components, Postgres through `pg`. | `protocol/` |
| `tools/` | `check-text.ts` (no em or en dashes in pages and docs), `site/deploy.sh` (deploy and prove), `site/shots.ts` (screenshots and accessibility checks). | |
| `docs/` | Decisions, design, threat model, legal questions, research. | |

Files in `protocol/src/`:

| File | Holds |
|---|---|
| `types.ts` | Record and charter shapes. Every number is an integer: shares, sats, heights, basis points. |
| `canonical.ts` | Canonical JSON (RFC 8785 restricted to null, booleans, strings, safe integers, arrays, plain objects) and SHA-256. |
| `parse.ts` | Strict parsing of every record type, with bounds on every field. Unknown fields are refused. |
| `records.ts` | Record bytes and ids, the signature digest, which types are register entries. |
| `bundle.ts` | `signRecord`, `stampMessage` (the exact text a signer approves), `checkSignature`, `verifyBundle`. |
| `anchors.ts` | `otsAnchorCheck`: resolves a proof to a block height using a header source. |
| `fold.ts` | The fold, the publication witness's chain (`witnessing`) and `count` (tallies). |
| `vesting.ts` | Vesting by block height in integer arithmetic. |
| `needs.ts` | Who must sign a record, worked out from the current state. |
| `root.ts` | `summarize` and `stateRootOf`: the state root everyone compares. |
| `defaults.ts` | The default charter and vesting schedule. |
| `explain.ts`, `lint.ts` | The charter in plain sentences, and findings that are dangerous, contradictory or unusual. |

## 3. The pieces at runtime

```
   person's browser                        Vercel (Next.js)                    outside
 +-------------------------+   HTTPS   +------------------------------+
 | pages (server-rendered) |<--------->| proxy.ts: session gate, CSP  |
 | SignPanel: passkey PRF  |           | pages + /api routes          |   +--------------------+
 |  -> key -> OC Stamp     |           | server/register/store.ts     |-->| OTS calendars      |
 | VentureLive: refold     |           | server/register/anchors.ts   |   +--------------------+
 | Verifier: proofs+fold   |----+      | server/auth/*                |   +--------------------+
 +-------------------------+    |      +--------------+---------------+-->| mempool.space,     |
                                |                     | pg, TLS           | blockstream.info   |
                                |      +--------------v---------------+   +--------------------+
                                |      | Supabase Postgres, schema     |            ^
                                |      | cohold (transaction pooler)   |            |
                                |      +------------------------------+            |
                                +------------------------------------------------->+
                                   headers, tip (browser verifier)
 +-------------------------+
 | node verify/cli.ts      |---- bundle.json from cohold.space, or a file
 | (your machine)          |---- headers from two explorers, or your own node (--headers)
 +-------------------------+
```

A Vercel cron calls `/api/cron/anchors` every 10 minutes (`web/vercel.json`): it signs the
publication witness's checkpoints and moves anchors along (section 9).

## 4. Records

### Types

| Kind | Types | Chained | Who must sign (`needsFor`, enforced again by the fold) |
|---|---|---|---|
| Formation | `formation` | Starts the chain; its id is the venture id | Every founder and every first holder |
| Register entries | `issue`, `proposal`, `resolution`, `milestone`, `rekey`, `resign` | Each names the entry before it (`prev`) | Issue: the registrar, each recipient, and every seated founder if founders authorize it. Proposal: one owner with votes or a seated founder. Resolution: anyone. Milestone: its named counterparty. Rekey: old key, new key and registrar. Resign: the founder. |
| Detached | `ballot`, `update`, `checkpoint` | Name the venture (a ballot its proposal; a checkpoint the witness's previous checkpoint), not a register entry | Ballot: the voter. Update: a seated founder. Checkpoint: the charter's witness alone; the server signs its own and refuses any sent to it (403). |

The registrar is set in the charter: `threshold` seated founders (by default a majority of them),
or named keys. For a rekey of a seated founder, the key being moved does not count toward the
registrar: the other seated founders supply it. An update counts only if a signer held a seated
seat when Bitcoin dated it (`docs/THREAT_MODEL.md` T8 and T9).

### Bytes, ids, signatures

- **Bytes.** `recordText(body)` is the canonical JSON followed by one LF. The database stores these
  exact bytes and never re-serializes them.
- **Id.** `recordId(body)` is the SHA-256 of the bytes, 64 lowercase hex.
- **Stamp.** A signer approves this text (`stampMessage`), and their key signs its SHA-256, the stamp
  id, with BIP-322:

  ```
  oc-stamp:v1
  address: <signer's address>
  content_hash: sha256:<record id>
  content_length: <bytes>
  content_mime: application/vnd.cohold.record+json
  signed_at: <UTC, whole seconds>
  ```

- **Signature digest.** What gets anchored:
  `sha256("cohold-sig:v1\n" + stampId + "\n" + canonicalSignature)` (`signatureDigest`). Anchoring
  the signature, not the text, is what makes an anchor prove when the signature existed
  (`docs/DECISIONS.md` D4).
- **Addresses.** Mainnet only, bech32 in lowercase, and never P2WSH, which cannot sign BIP-322 here
  (`address` in `parse.ts`). Keys made in the browser are Taproot (`p2tr`).

Anything that changes bytes, ids, the fold or the state root breaks existing signatures or roots, so
it is a protocol version change.

## 5. Record lifecycle

```
 draft            cohold.drafts: the charter builder's working copy, edited by its owner;
   |              co-founders join by invitation and attach their own key
   | freeze: formationFrom(draft, server tip, random nonce) -> createRecord
   v
 collecting       cohold.records with published_at null; needs = needsFor(state, body)
   |              each signer: /r/<id> -> SignPanel -> signRecord -> POST /api/records/<id>/stamps
   |              addStamp: checkSignature, store stamp, submitAnchor(digest)
   v
 published        publishIfComplete sets published_at once every signature it needs is in;
   |              now in bundle.json and in every fold (provisional view)
   | cron: upgradeAnchors -> header check
   v
 anchored         cohold.anchors status confirmed, with height and block hash;
                  now counts in the confirmed view
```

- A formation that becomes published also gets a directory row and a slug (`onFormed` in
  `web/server/drafts.ts`). The venture exists from then on.
- Editing a draft that is being signed withdraws its formation record (`withdrawRecord`) and goes
  back to editing.
- Register entries and detached records skip the draft step. The page that offers the action builds
  the body (`Propose.tsx`, `Vote.tsx`, the resolution from `resolutionFor` in `web/lib/resolve.ts`),
  posts it to `/api/records`, and sends the person to `/r/<id>` to sign.
- `createRecord` refuses a register entry whose `prev` is not the current head (HTTP 409), so two
  people cannot queue conflicting entries blind. If two are published on the same head anyway, the
  fold keeps the one completed first and marks the other orphaned.

A vote end to end:

```
 proposal (one owner or founder signs)  -> takes effect when anchored; weights fixed then
 ballots  (each voter signs)            -> count if anchored at or before `closes`
 resolution (anyone signs)              -> must list exactly the counting ballots and the recount;
                                           "deadline" after the close, "consent" once yes is a
                                           majority of all votes
 issue    (registrar + recipients)      -> only for a passed vote to issue shares, issuing exactly
                                           what it authorized
```

## 6. The fold and the state root

`fold(records, { at, provisional })` in `protocol/src/fold.ts`.

**Input.** For each record: its id, its body, and a map from each verified signer's address to the
height its signature was anchored at (the earliest if several), or null. Checking signatures and
anchors happens before the fold (`verifyBundle`), so the fold itself is pure.

**Time.** An unanchored signature counts from its record's declared height in the provisional view
(so looking further ahead never moves it), and not at all in the confirmed view. A record is complete when the signatures it needs are anchored: the latest of
the required individual signers, and the k-th earliest of each group. A register entry takes effect
at the latest of its completion, the previous entry's effective height and its own declared height.
When the charter names a witness, a signature's time is first raised to the witness checkpoint
that lists it (`witnessing`, `docs/specs/REGISTER.md` section 15).

**Steps.**

1. Exactly one formation. Every founder and first holder must have signed, and its declared height
   may not be above its anchor. Seats and lots are created.
2. Index the rest: register entries by `prev`, ballots by proposal, updates. Records for another
   venture are set aside.
3. Walk the chain from the formation. At each head, check each candidate's declared height, work out
   who must sign it against the state at that point, and find its completion. Sort the candidates by
   completion (then id). The first that validates at its effective height is applied; the rest are
   orphaned. Before applying anything at a height, end every founder term that ran out by then
   (`advance`), which stops or cancels those founders' unvested shares.
4. Tally every proposal as of `at`.
5. Keep updates signed by a founder.

**Output.** `VentureState`: the charter in force and its history, share classes, lots with vesting
as of `at`, holders with votes and vote share, seats, proposals with ballots and tallies, updates,
every register entry with its status (`applied`, `rejected`, `orphaned`, `pending`, `later`) and the
reason, the list of refused records, and the witness's chain as the fold counts it (`witness`, not
in the state root).

**State root.** `stateRootOf(state)` is the SHA-256 of the canonical JSON of `summarize(state)`:
the venture id, `at`, the provisional flag, the head, the charter version, each class's counts, each
holder's holdings and votes, each seat, each proposal's status and tally, and every applied entry
with its effective height. Two machines with the same records, the same `at` and the same mode get
the same root. (`stateRoot` in `bundle.ts` hashes any value; the roots shown in the app and the CLI
are `stateRootOf`.)

## 7. Where the same code runs

| Protocol code | Server | Browser | CLI |
|---|---|---|---|
| `parseBody`, `recordId`, `checkSignature` | Every new record and stamp (`createRecord`, `addStamp`) | | Inside `verifyBundle` |
| `signRecord`, `stampMessage` | | `SignPanel.tsx` | |
| `needsFor`, `missing`, `canSign` | `store.ts`, `/r/<id>` | | |
| `fold`, `stateRootOf` | `ventureView`: twice per view (provisional and confirmed) | `VentureLive.tsx` (refold, time travel, root check) and `Verifier.tsx` | `cli.ts`, both modes |
| `verifyBundle`, `otsAnchorCheck` | | `Verifier.tsx` (`/verify`) | `cli.ts` |
| `lint`, `explain` | Record and invitation pages | Charter builder | |
| `count` | Vote page (`resolutionFor`) | | |

The browser and the CLI differ in what they check. The venture page refolds signer lists and anchor
heights that the server supplies, and compares its root with the server's. `/verify` and the CLI
check every signature and every proof themselves. Only the CLI, run from a checkout you trust with
headers you trust, is independent of Cohold (`docs/THREAT_MODEL.md` section 4).

## 8. Storage

Postgres, schema `cohold` (`web/db/migrations/0001_init.sql`, plus `0002_backing.sql` for patron
backing and `0003_witness.sql`, a unique index so the witness never stores two checkpoints after
the same one). Checkpoints are rows in `records` like any other record.

| Table | Holds | Canonical, derived, or app state |
|---|---|---|
| `records` | `body`: the exact signed bytes. `id`, `venture`, `type`, `needs`. `published_at`, `withdrawn_at`, `created_by`. | `body` is canonical. `id`, `venture`, `type` and `needs` derive from it. `published_at` and `withdrawn_at` are Cohold's decisions: they decide what is in the bundle and cannot be recomputed. |
| `stamps` | Each signature's OC Stamp `envelope`, plus `address`, `stamp_id`, `digest`, who uploaded it. | The envelope is canonical. The rest derives from it and the record. |
| `anchors` | Per signature digest: the OpenTimestamps proof (`ots`), `status`, `height`, `block_hash`. | The proof is evidence and cannot be remade with the same time. Status, height and block hash are a cache of checking it against headers. |
| `ventures` | Slug, name, tagline, `listed`, Lightning address. | App state: a directory. Everything that matters is in records. |
| `supporters` | Imported Cosign supporters and patron gifts. | App state, not in the register. |
| `people`, `keys` | People (email, orangecheck id, display name). Keys: address, kind, credential id, and the signed statement that proved control. | App state. Keys link addresses to people privately. |
| `sessions`, `auth_codes`, `rate_limits`, `challenges`, `oc_tokens` | Sign-in state. Only hashes or MACs of secrets. | App state. |
| `drafts`, `invites` | Charter builder copies, invitation token hashes. | App state. |
| `audit_log` | Who did what. | App state. |
| `oauth_clients`, `oauth_codes`, `oauth_grants`, `oauth_tokens` | Connected apps (section 12): registered apps, one-use codes, each person's grant to an app, and hashes of its tokens. | App state. |

If the database vanished, every published venture could be rebuilt from any copy of its bundle; the
directory, accounts and drafts would be lost.

Reading a venture (`ventureView` in `web/server/register/store.ts`): load published records and
their stamps joined to confirmed anchors, turn them into the fold's input (`toSigned`), and fold at
the current tip twice, provisional and confirmed. Nothing derived is stored.

## 9. Anchoring pipeline

```
 stamp arrives    addStamp -> checkSignature -> insert stamps(digest)
                  -> submitAnchor(digest): submitToCalendars, 1 success within 8 s
                  -> anchors(digest, ots, 'pending')
 every 10 min     GET /api/cron/anchors (Bearer CRON_SECRET)
                  -> checkpointAll: for each published venture whose charter names this host's
                     witness, sign a checkpoint at the tip listing every signature on its
                     published records not listed yet, chained to the last; with nothing new,
                     only once 144 blocks have passed. Record and stamp go in one transaction,
                     then submitAnchor(digest)
                  -> submitMissing(20): resubmit stamps whose digest has no anchors row yet
                  -> upgradeAnchors(40, 300): up to 40 pending proofs not checked in 5 minutes,
                     never-checked first
                  -> upgradeProof (asks the calendars for the Bitcoin attestation)
                  -> verifiedAnchor: header at that height must carry the proof's Merkle root,
                     carry real proof of work, and be the same at both explorers
                  -> anchors status 'confirmed', height, block_hash
 hourly           the same cron sweeps expired sessions, codes and rate counters, and retries
                  deleting the orangecheck identities of deleted accounts (retryForgotten)
```

- Calendars are `@orangecheck/stamp-ots`'s defaults: two run by the OpenTimestamps project and one
  third-party.
- Headers come from mempool.space and blockstream.info, which must return the same header for a
  height, and each header must meet its own proof-of-work target at no less than `MIN_DIFFICULTY`
  (`checkedHeaderSource` in `protocol/src/anchors.ts`). The server, the CLI and the browser
  verifier all use it; the CLI's `--headers` swaps in one source of your choosing.
- The server's tip (`tipHeight` in `web/server/chain.ts`) asks both explorers at once, takes the
  lower answer, caches it for a minute, and requires it to be above 900,000. The tip sets the
  height written into new records (which must be within 12 blocks of it) and the "now" a venture
  is shown at.
- A submission that fails is logged; the cron resubmits it on its next run.
- **The witness** (`web/server/register/witness.ts`, `docs/DECISIONS.md` D16). Its key is the
  `WITNESS_KEY` setting (64 hex); new drafts name its Taproot address in the charter, with a grace
  of 1,008 blocks. Without the setting, new charters name no witness and the cron signs nothing.
  The key must never change: charters name its address, and a new key would leave every one of
  them with a silent witness. The heartbeat of 144 blocks sits well inside that grace, so a few
  failed runs never silence it. A second checkpoint after the same one would be public proof of
  equivocation, so the unique index in `0003_witness.sql` makes an overlapping run's insert do
  nothing. A checkpoint is published the moment it is stored and anchored like any signature.

## 10. Public endpoints

| Endpoint | What | Notes |
|---|---|---|
| `GET /v/<slug>/bundle.json` | Everything a verifier needs (below). | `Access-Control-Allow-Origin: *`, `Cache-Control: no-store`. |
| `GET /api/records/<id>` | One record's body, exact bytes, stamps and whether it is published. | Works for records still collecting signatures. Proofs are only in the bundle. |
| `/v/<slug>` | The venture page: cap table, seats, votes, updates, register, time travel, root check. | Folds in the browser from server-supplied signer lists. |
| `/verify?v=<slug>` | The browser verifier. | Checks signatures and proofs against headers two explorers agree on. |
| `GET /api/health` | Database reachable, and the build's commit. | |
| `GET /api/witness` | This host's witness: `address` (`null` without `WITNESS_KEY`), `grace_blocks` (1,008) and `heartbeat_blocks` (144). | Cached 5 minutes. Charters made here name this address. |

The bundle (`Bundle` in `protocol/src/bundle.ts`):

```json
{
  "cohold_bundle": 1,
  "venture": "<formation record id>",
  "written_at_height": 978000,
  "records": [{ "body": { "cohold": 1, "type": "formation", "...": "..." }, "stamps": ["<OC Stamp envelope>"] }],
  "anchors": { "<signature digest>": { "proof": "<base64 OpenTimestamps proof>", "claimed_height": 978004 } }
}
```

Only published, unwithdrawn records are included. `written_at_height` and `claimed_height` are the
publisher's claims; verifiers ignore them and walk each proof to a header themselves. To verify:

```sh
node verify/cli.ts https://cohold.space/v/<slug>                          # two explorers
node verify/cli.ts ./<slug>.cohold.json --at 978000 --headers <esplora api>
```

## 11. Sign-in, sessions and keys

Signing in decides what a person may see and draft. Only signatures decide what is true
(`docs/DECISIONS.md` D11).

```
 email      POST /api/auth/code    rate limits; HMAC(email, code) stored per (email, asking browser)
            POST /api/auth/verify  code checked once; person created on first sign-in; session
 key        POST /api/auth/challenge -> sign "Sign in to <host>. nonce" -> POST /api/auth/key
            (an unknown key may start a new account: 10 an hour per network)
 orangecheck  popup returns a token -> POST /api/auth/oc with it in Authorization: Bearer;
            audience = the configured origin, revocation handle required, jti used once,
            token revoked after use; links to the signed-in person
 add a key  POST /api/keys/challenge (signed in) -> key signs a statement naming the person
            -> POST /api/keys
```

- **Sessions** (`web/server/auth/sessions.ts`): 32 random bytes in `__Host-cohold_session`
  (`HttpOnly`, `Secure`, `SameSite=Lax`); only the SHA-256 is stored; 14 days idle, 60 days at most.
- **Gate** (`web/proxy.ts`): `/home`, `/drafts`, `/key` and `/new` need a session; every API needs
  one except sign-in, cron, health, the witness, reading a record, and the two public patron backing routes. Live
  sessions are remembered for 30 seconds per instance; handlers check again. The MCP and OAuth
  endpoints for connected apps (section 12) pass straight through: they take no cookie.
- **CSRF:** JSON POSTs must carry this site's `Origin` and must not be cross-site (`readBody` in
  `web/server/auth/flow.ts`); server actions are checked in the proxy too.
- **Headers:** every page gets a fresh-nonce CSP (`script-src 'self' 'nonce-...' 'strict-dynamic'`,
  `connect-src` limited to the site and the two explorers, `frame-ancestors 'none'`), plus `nosniff`,
  `X-Frame-Options: DENY`, a strict referrer policy and HSTS (`web/next.config.ts`).

### Signing keys in the browser (`web/lib/keys.ts`)

| Kind | Where the private key is | How it is made |
|---|---|---|
| Passkey | Nowhere: derived again for each signature | `navigator.credentials.get` with `rpId = location.hostname`, user verification required, PRF input `sha256("cohold/v1/prf")`. Key = `HKDF-SHA256(PRF output, salt "cohold/v1/signing-key", info "secp256k1")`, 32 bytes, checked to be a valid secp256k1 scalar. Address: Taproot. |
| Device | `localStorage` (`cohold.device-keys`), plain hex | Random 32 bytes, for browsers without PRF. Can be exported. |
| Wallet | The person's own wallet | They sign the stamp id with BIP-322 and paste the signature. |

The server stores only addresses and the statement each key signed to prove control. A passkey key
can be derived only on the host it was made on (`docs/THREAT_MODEL.md` T14).

## 12. Connected apps (MCP)

A person can connect Claude (claude.ai connectors, Claude Code), ChatGPT or any MCP client to their
account at `https://cohold.space/mcp`. The app then reads what the person can read and prepares what
they could prepare on the site. It never signs: nothing on the server can.

```
 MCP client                         Cohold                                   person's browser
   | POST /mcp (no token) ---------> 401, WWW-Authenticate: resource_metadata
   | GET /.well-known/oauth-protected-resource/mcp, /.well-known/oauth-authorization-server
   | POST /oauth/register ---------> client id (public: no secret), or its metadata URL as one
   | opens /oauth/authorize ------------------------------------------------> sign in (fresh),
   |                                                                          consent: Allow
   | <-------------------------------- redirect_uri?code&state&iss <-------- /api/oauth/consent
   | POST /oauth/token (code + PKCE verifier) -> access (1 h) + refresh (rotates)
   | POST /mcp, Bearer access -----> tools: read, draft, prepare ----------> /r/<id>: read, sign
```

- **Where.** `web/server/mcp/`: `oauth.ts` (the OAuth rules as pure functions over a store),
  `store.ts` (that store in Postgres, the access check, the person's list), `http.ts` (discovery
  documents, CORS, the 401 challenge, the stateless Streamable HTTP transport from
  `@modelcontextprotocol/sdk`), `tools.ts` (the tools), `views.ts` (what they answer), `owner.ts`.
  Routes: `web/app/mcp`, `web/app/oauth/{authorize,token,register,revoke}`,
  `web/app/.well-known/oauth-*`, `web/app/api/oauth/{consent,disconnect}`. Tables:
  `web/db/migrations/0007_oauth.sql`.
- **OAuth 2.1.** Cohold is its own authorization server (RFC 8414) for its one protected resource,
  `/mcp` (RFC 9728). Apps register themselves (RFC 7591) with https redirect URIs, or http on
  `localhost` or `127.0.0.1` (any port at use, RFC 8252). The authorization code flow only, with
  PKCE S256 (plain is refused). Codes last 5 minutes and work once. Access tokens last an hour;
  refresh tokens rotate on every use and expire after 30 days unused. Codes and tokens are random
  and stored only as SHA-256. A code or refresh token used twice ends its grant and every token from
  it. Answers carry `iss` (RFC 9207). Revocation (RFC 7009) of either token ends the grant.
- **Metadata documents.** An app may skip registration and use as its client id the https URL of
  a JSON document it publishes about itself (draft-ietf-oauth-client-id-metadata-document), as
  Claude (`https://claude.ai/oauth/mcp-oauth-client-metadata`), Claude Code and ChatGPT
  (`https://chatgpt.com/oauth/client.json`) prefer when the server metadata says
  `client_id_metadata_document_supported`. Cohold fetches it (`documentClient` in `store.ts`): a
  public host by name on port 443, no redirects, 5 seconds, 10 KB, at most 60 fetches an hour per
  host. The document must name itself by that URL and list redirect URIs Cohold would accept at
  registration (`parseClientDocument` in `oauth.ts`); it is kept as an `oauth_clients` row, read
  again after an hour. Every app is public to Cohold: one whose document prefers `private_key_jwt`
  (ChatGPT's) is held to PKCE like the rest.
- **Consent.** `/oauth/authorize` is a page: signed out, it sends the person to `/signin` and back
  (the request is re-encoded so `safeNext` in `web/lib/next.ts` keeps it whole). It needs a sign-in
  from the last ten minutes, like adding a key. It names the app as the app named itself, shows the
  host it will return to, lists what the app may and may never do, and answers through
  `/api/oauth/consent` (same-origin JSON), which checks the request again.
- **Scopes.** `read` (the person's account, ventures, drafts, records waiting for them, any public
  venture), `prepare` (create and edit drafts, invite co-founders, prepare records), `owner` (the
  owner tools; granted only to Cohold's owner, `OWNER_EMAILS` or `OWNER_DIDS`, who ticks a box for
  them, and listed only while they still are). An app that asks for nothing gets `read prepare`.
  Each request builds a server with only the tools its scopes allow.
- **A grant is the person's.** It ends when the person disconnects it on `/key`, when they are
  signed out everywhere (`endAllSessions`, which the owner's sign-out uses too), when they are
  suspended (`people.suspended_at`, checked on every call), and, for a grant allowed from an
  orangecheck session, when orangecheck signs that session out. Connecting the same app again
  replaces the old grant.
- **Tools.** Read: `search` and `fetch` (the two ChatGPT's deep research and company knowledge
  call, answering `structuredContent` in OpenAI's shapes), `search_ventures`, `get_venture`, `list_records`, `get_record`, `get_vote`,
  `venture_clock`, `verify_venture` (the CLI's checks, run on Cohold's server), `whoami`,
  `my_ventures`, `my_drafts`, `get_draft`, `my_pending_signatures`. Prepare: `create_draft`,
  `edit_draft`, `invite_cofounder`, `prepare_charter_signing` (`freezeDraft`), and
  `prepare_proposal`, `prepare_ballot`, `prepare_result`, `prepare_issue`, `prepare_update`,
  `prepare_key_change`, `prepare_resignation`, which build the same bodies the pages build and store
  them with `createRecord`. Each answers the record's `/r/<id>` link and who must sign. Owner:
  `owner_overview`, `owner_find_person`, `owner_sign_out_person` (`web/server/owner-console.ts`,
  shared with `/api/owner`). Prompts: `whats_waiting_for_me`, `explain_venture`, `start_a_venture`.
  `/connect` lists the same tools from `web/lib/mcp-catalog.ts`, and shows each app's steps.
- **Limits and audit.** 600 calls per grant an hour, one message per request (no batches); 20
  `verify_venture` checks per person an hour; 20 invitations per person an hour through MCP;
  registrations 200 an hour per network and 2,000 in all; apps nobody connected are swept after a
  day by the hourly cron, with expired codes and tokens. Every consent, denial, grant, refresh,
  revocation, reuse, and every tool call that changes something (and every owner tool) is in
  `audit_log`.

## 13. Deploy and operations

- **Deploy:** `tools/site/deploy.sh`. It archives the committed tree at HEAD (never the working
  tree), deploys it to the Vercel project `cohold` (root directory `web`, Node 24) with the commit as
  `COHOLD_BUILD`, and proves the live site serves that commit: build marker, security headers,
  assets, a 404, `/signin`, `/api/health`, `/api/witness` naming a key, and screenshots of every
  sitemap page at three widths in light and dark with an accessibility check. `www.cohold.space`
  redirects to `cohold.space`.
- **Settings:** production variables are created once and never printed: database URL, mail sender
  and key, orangecheck project key and secret, `PUBLIC_ORIGIN` (`https://cohold.space`), and
  generated `CODE_SECRET`, `CRON_SECRET` and `WITNESS_KEY` (`web/server/env.ts` checks them all at
  first use). `deploy.sh` makes each only when it is missing, so `WITNESS_KEY` is never replaced.
- **Database:** Supabase Postgres. The app connects through the transaction pooler (port 6543), at
  most 5 connections per instance, with TLS pinned to Supabase's root certificate
  (`web/server/db.ts`). Nothing sets session state on that pooler.
- **Migrations:** `pnpm --filter @cohold/web migrate` runs `web/scripts/migrate.ts` through the
  session pooler (port 5432) only; it refuses 6543. Each file runs once in its own transaction, then
  Supabase's API roles (`anon`, `authenticated`) lose all access to the `cohold` schema.
- **Cron:** `web/vercel.json` schedules `/api/cron/anchors` every 10 minutes, authorized by
  `CRON_SECRET`. It signs due witness checkpoints, then resubmits and upgrades anchors.
- **Checks:** `pnpm test`, `pnpm typecheck`, `pnpm lint` (Biome plus `tools/check-text.ts`), and
  `node web/scripts/smoke.ts <origin> <name>` for the whole Phase 1 flow over HTTP.

## 14. What Phase 2 adds

None of this is built. Order matters: several fixes in `docs/THREAT_MODEL.md` (T3, T5, T8, T9, T16,
T17) should land before any record touches money.

### Settlement (`docs/research/SETTLEMENT.md`)

The locked assurance contract. Each backer locks the exact amount in their own Taproot output; every
spend path needs their key. At lock time their wallet pre-signs one `SIGHASH_ALL|ANYONECANPAY`
payment per raise level, valid only in a transaction that pays the venture's treasury the full
amount, plus two refunds: one an independent cancellation agent can complete, one anyone can push
after a refund height. At the deadline the venture co-signs and broadcasts if the locks add up;
otherwise the refunds go out. Cohold holds no key.

New records, each signed and anchored like today's: raise terms (from the venture), lock (outpoint,
descriptor, amount), signed-input bundle (stored privately, hash on the record), cancellation, close
(chosen level, included and excluded locks), settlement (raw transaction and txid), fee top-up,
issuance (after 6 confirmations, shares per lock, carried out as an `issue` entry by the registrar),
refunds. Eligibility attestations stay private, referenced by hash.

New components: a browser wallet on a separate origin, built on `@scure/btc-signer` with PSBTv2; a
PSBT checker on the server that refuses a bundle whose sighash, outputs, locktime or sequence differ
from the raise terms; an agent service run by someone other than Cohold or the venture. One
settlement holds at most 927 backers with script-path inputs (1,730 with MuSig2 later).

### Nostr publication

Every record and stamp, and the proofs, published as Nostr events so copies exist outside Cohold
(`docs/OPEN_QUESTIONS.md` item 7). The fold does not change. Withheld records are answered by the
publication witness instead (`docs/THREAT_MODEL.md` T5).

### The private register (OC Lock)

Holders' legal names, postal addresses and tax status, encrypted with OC Lock so the company (and
each holder for their own entry) can read them. Each issuance's `register_ref` becomes the salted
SHA-256 of its entry, so the public record proves an entry exists without showing it. Stockholder
lists and post-issuance notices are produced from it (`docs/LEGAL_OPEN_QUESTIONS.md` Q1).

### A transfer agent as registrar

A charter amendment to `registrar: { by: "keys", ... }` hands the register to a registered transfer
agent's keys, with a transfer record whose registrar checks lockups, rights of first refusal and
approved holders (`docs/LEGAL_OPEN_QUESTIONS.md` Q4 and Q14).
