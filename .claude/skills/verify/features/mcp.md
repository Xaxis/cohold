# Connected apps (MCP)

The MCP server at `/mcp` and the OAuth 2.1 that guards it: an app (Claude, ChatGPT, any MCP
client) registers, a person allows it, and it reads and prepares through their account. It never
signs: signing acts come back as `/r/<id>` links.

<!-- covers: page:/oauth/authorize, page:/connect, api:* /mcp, api:* /oauth/*, api:* /.well-known/*, api:* /api/oauth/* -->

## Sub-features

- discovery: `GET /.well-known/oauth-protected-resource` (and `.../mcp`, RFC 9728) names `/mcp`
  and Cohold as its authorization server; `GET /.well-known/oauth-authorization-server` (RFC 8414),
  with `client_id_metadata_document_supported: true` and `offline_access` (accepted, ignored).
- challenge: `/mcp` without a working token answers 401 with
  `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp"`
  (plus `error="invalid_token"` for a bad one). GET and DELETE answer 405 once the token is checked.
- register: `POST /oauth/register` (RFC 7591), JSON `{client_name, redirect_uris}`; https, or http
  on localhost or 127.0.0.1. Always a public client.
- metadata documents (CIMD): a `client_id` that is an https URL is fetched and checked
  (`parseClientDocument` in `oauth.ts`, `documentClient` in `store.ts`), kept as an
  `oauth_clients` row for an hour. The real ones: `https://claude.ai/oauth/mcp-oauth-client-metadata`
  (Claude), `https://claude.ai/oauth/claude-code-client-metadata` (Claude Code, loopback on any port)
  and `https://chatgpt.com/oauth/client.json` (ChatGPT). One that can't be read shows "Cohold
  couldn't read this app's details" on the page.
- authorize: `/oauth/authorize?response_type=code&client_id&redirect_uri&code_challenge&code_challenge_method=S256&state&scope&resource`.
  Signed out it sends the browser to `/signin?next=...` and back. Needs a sign-in from the last ten
  minutes, else "Sign in again". Allow and Deny post to `POST /api/oauth/consent {params, allow,
  owner}`, which answers `{redirect}`.
- token: `POST /oauth/token` (form): `authorization_code` with `code_verifier`, or
  `refresh_token` (rotates; a reused one ends the grant). Revoke: `POST /oauth/revoke {token}`.
- tools: read (`search` and `fetch`, ChatGPT's shapes with `structuredContent`, `search_ventures`, `get_venture`, `list_records`, `get_record`, `get_vote`,
  `venture_clock`, `verify_venture`, `whoami`, `my_ventures`, `my_drafts`, `get_draft`,
  `my_pending_signatures`), prepare (`create_draft`, `edit_draft`, `invite_cofounder`,
  `prepare_charter_signing`, `prepare_proposal`, `prepare_ballot`, `prepare_result`,
  `prepare_issue`, `prepare_update`, `prepare_key_change`, `prepare_resignation`), owner
  (`owner_overview`, `owner_find_person`, `owner_sign_out_person`), by scope `read`, `prepare`,
  `owner`. Prompts: `whats_waiting_for_me`, `explain_venture` (read), `start_a_venture` (prepare).
  `initialize` names the server Cohold 1.1.0 with the icon `<origin>/icon.svg`.
- the guide: `/connect` ("Connect Claude or ChatGPT to Cohold"): an app picker (Claude, Claude
  Code, ChatGPT, Other apps; `#claude-code`, `#chatgpt`, `#other` open on that tab, arrow keys
  move), the address with Copy (hidden on tabs whose steps carry their own command), then per app
  "Before you start" (plans, workspaces, an account), the steps (Claude and ChatGPT start with a
  button to their settings; Cursor and VS Code are named, with copyable config), and "Then try"
  ("Who am I on Cohold?" proves it worked). Below: the landing's assistant demo (`AgentDesk`, its
  styles in `_landing/agent.css`) beside "What it can do", and for developers a copyable `curl`
  of the metadata, the endpoint, sign-in and tokens, and every tool and prompt behind a disclosure,
  from `web/lib/mcp-catalog.ts`. Linked from the header ("Assistants"), the footer, the landing's
  assistant section and `/key`'s empty Connected apps.

## How to reach it

- Launch per `../SKILL.md`, adding `OWNER_EMAILS=smoke-test-mcp-owner@example.com` (owner tools for
  the smoke's owner) and `OCHK_CONNECT_KEY=` (no orangecheck identity from the local sign-ins).
- The tables come from `web/db/migrations/0007_oauth.sql`. Until it is applied, `/key`, the cron's
  hourly sweep, the owner's sign-out and every OAuth endpoint fail: migrate before deploying.
- A real client: `claude mcp add --transport http cohold <origin>/mcp`, or a claude.ai or ChatGPT
  connector with the URL `<origin>/mcp`. They need https, so the live site.

## How to check it

Static: `cd web && node --conditions=react-server --test test/mcp.test.ts` (13 tests: PKCE against
RFC 7636's vector, code single use and expiry, binding to app, redirect URI and verifier, refresh
rotation and reuse, revocation, redirect URI rules, registration, owner scope, the authorize URL
surviving `safeNext`, and `/mcp` refusing every call without a working token).

Runtime, the whole flow (from `web/`, against the launched server):

```sh
MAIL_DIR=$MAIL node scripts/mcp-smoke.ts http://localhost:$PORT "Smoke Test MCP"
```

Proves it when it ends `all checks passed` (96 checks on 2026-12-16): discovery and the 401;
`tools/list` exactly matching `web/lib/mcp-catalog.ts` (28 for the owner); `search` and `fetch` in
ChatGPT's shapes, by id and by page URL; the three prompts; `initialize` on 2025-11-25 with the
icon; the consent page naming Claude, ChatGPT and Claude Code from their real metadata documents,
each refusing a redirect URI its document doesn't list; Claude Code's document connecting end to
end; a client id at 127.0.0.1 or an unknown host refused on the page;
registration; signed out to `/signin` and back; consent, Deny and Allow; the code traded once (a
second use ends that grant); `tools/list`; reads on `demo-co` including `verify_venture` (roots
match); a venture drafted, invited, prepared and formed through the tools with both founders
signing through `/api/records/<id>/stamps`; a vote prepared, voted and resolved; the member never
getting owner tools; refresh rotation and reuse ending the grant; revoke; Disconnect on `/key`;
`owner_sign_out_person` answering with the desk link, then the owner's `POST /api/admin
{op:"sign_out"}` ending the member's app and browser session; each followed by a 401. Then
check the venture independently and forget it:

```sh
node verify/cli.ts http://localhost:$PORT/v/smoke-test-mcp        # exit 0, the vote resolved, passed
node --env-file=.env web/scripts/forget-venture.ts smoke-test-mcp \
  --people "Ada MCP Smoke,Ben MCP Smoke" --force                   # from the repository root
```

Runtime, with the official SDK client (the code Claude Code builds on), once per way an app
identifies itself, each with its own smoke-test address (codes are 30 seconds apart per address):

```sh
node scripts/mcp-sdk.ts http://localhost:$PORT $MAIL smoke-test-mcp-sdk-a@example.com cimd
node scripts/mcp-sdk.ts http://localhost:$PORT $MAIL smoke-test-mcp-sdk-b@example.com dcr
node --env-file=.env web/scripts/forget-venture.ts smoke-test-none --people "MCP SDK Smoke cimd" --force
node --env-file=.env web/scripts/forget-venture.ts smoke-test-none --people "MCP SDK Smoke dcr" --force
```

Proves it when each ends `sdk client: all checks passed` (19 checks on 2026-12-16): the SDK reads
the 401, picks Claude Code's document (cimd) or registers (dcr), asks for `/mcp` with S256, trades
the code, lists 25 tools (14 read-only) and the 3 prompts, runs `search`, `fetch` (validated
against their output schemas) and `verify_venture`, renews without asking the person, rotates the
refresh token, and gets a 401 after revoking.

Runtime, by hand:

```sh
curl -s localhost:$PORT/.well-known/oauth-protected-resource/mcp        # resource, authorization_servers
curl -si -X POST localhost:$PORT/mcp -H 'content-type: application/json' -d '{}' | grep -i www-auth
```

Proves it when the metadata names `<origin>/mcp` and the POST answers 401 with
`resource_metadata=`.

## Gotchas

- The page `/connect` and the server can't drift: the smoke compares the owner's `tools/list` with
  `web/lib/mcp-catalog.ts`. Add a tool to both, or the smoke fails.
- Metadata documents are fetched from the real internet (claude.ai, chatgpt.com), at most 60 times
  an hour per host; the smoke reads three. Offline, those checks fail.
- The smoke's people have emails, so `forget-venture.ts` needs `--force`. It deletes their
  orangecheck identities too: the live cron gives one to every new person within ten minutes,
  whatever the local server's settings. It leaves the `auth.code_sent` audit rows (no actor) and the
  `code-*` and `guess-*` rate-limit rows of the two addresses; delete those by hand.
- Each smoke run asks for one code per address; strangers get 5 an hour per address.
- Consent needs a fresh session: age one (`update cohold.sessions set created_at = now() -
  interval '11 minutes' where ...`) and `POST /api/oauth/consent` answers 403 `not_fresh`, and the
  page shows "Sign in again".
- A suspended person (`people.suspended_at`, from the owner's desk) is no one to `loadPerson`, so
  their connections stop at once; suspending also revokes them.
- `web/test/mcp-rules.test.ts` pins three of the review's rules: no redirect URI on Cohold's own
  host (loopback still fine), collecting records only to their maker or a key they wait on
  (`web/server/mcp/rules.ts`), and read-only scope while orangecheck can't be checked.
- Since the security review of 2026-12-11: batches are refused at `/mcp`, `verify_venture` is
  limited, errors before consent never redirect, `list_records` lists collecting records only to
  their maker or a key they wait on, and owner sign-out is a link to the desk.
- A dev server can keep a route compiled before an edit to a shared module (`../SKILL.md`, "A
  stale route"): restart it when a runtime check disagrees with the code.
