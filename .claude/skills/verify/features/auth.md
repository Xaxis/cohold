# Sign-in and keys

Join or sign in by an emailed code, by signing a challenge with a Bitcoin key, or with
OrangeCheck; then attach more keys to the account.

<!-- covers: page:/signin, page:/key, api:* /api/auth/*, api:* /api/keys*, api:* /api/me -->

## Sub-features

- page: `/signin` opens with two equal buttons under "With a passkey", "Sign in" and "Create an
  account" (which opens the name field and "Make my passkey and join"), then "Other ways: an email
  code", then orangecheck. On a phone the form comes before the explanation. `/key` shows a saved
  name as "Saved" beside the field; once a key exists, its passkey button reads "Add a passkey key" and is no longer primary.
- code: `POST /api/auth/code {"email"}` mails a code; `POST /api/auth/verify {"email","code"}` signs in.
- key: `POST /api/auth/challenge {}` returns `{id, statement}`; `POST /api/auth/key` with a
  BIP-322 signature of the statement signs in, or joins with `"create":true`.
- oc: `POST /api/auth/oc {}` with the token in `Authorization: Bearer` (the only place the route
  reads it; none answers 401 `oc_invalid`, an unreachable orangecheck 503 `oc_unavailable` with
  its `reason`), orangecheck sign-in from the official button (`SignInWithOrangecheck`); needs
  `OC_PROJECT_KEY` and `OC_SIGNING_SECRET`. The audience is `PUBLIC_ORIGIN`, never the request's
  Origin or Host. With `"link":true` in the body
  it links the identity to the signed-in account (`oc-decide.ts`: a session from the last ten
  minutes, an unlinked account, an identity no one else uses).
- oc unlink: `POST /api/auth/oc/unlink` (fresh session; refused when it is the last way in);
  ends the account's orangecheck sessions.
- sign out everywhere: a session from orangecheck keeps `oc_rh`, `oc_aud`, `oc_iat`;
  `oc-ended.ts` reads orangecheck's ended list (revoked ends the session; unreadable lets reads
  through and answers writes 503 via `apiViewer`/`optionalViewer`).
- Connect: every account not signing in with orangecheck gets `did_connect` from OC Connect
  (`connect.ts`, `OCHK_CONNECT_KEY`), made after each email or key sign-in
  (`after-sign-in.ts`) and by the cron (`backfill(10)`, backoff up to a day). `POST
  /api/auth/oc/claim` (fresh session) answers `{url}` for ochk.app. /key shows all of it
  (`app/key/OcIdentity.tsx`).
- Cohold's ochk.app project (`pk_test_WG2o6KbZ95CftADM`, origin https://cohold.space, Live since
  2026-12-11, paying nobody; the key kept its prefix) belongs to an
  account Cohold holds: a wallet key in the root `.env` only (`COHOLD_OC_WALLET_KEY`, never in
  Vercel). `node web/scripts/oc-integrator.ts <step>` drives ochk.app as that account (signin, look,
  switch, click, secret, connect); its session and screenshots stay in `.local/` (gitignored).
  orangecheck records the account as kept; the project moves to the owner's account only when they
  accept a move, which replaces the signing secret.
- Domain proof: the `oc-domain-verify` meta tag in `web/app/layout.tsx`. Removing it un-verifies
  the project.
- signout: `POST /api/auth/signout` clears `__Host-cohold_session`.
- add-key: `POST /api/keys/challenge {}` then `POST /api/keys {challenge,address,signature,kind,label}`.
  Both need a session from the last ten minutes (else 403 `not_fresh`; /key then shows "Sign in
  again"), and an account with an email is mailed a notice of the key (`keyAddedMail`).
- challenge: `POST /api/auth/challenge` is limited to 120 an hour per network prefix.
- passkey keys: `/key` derives a signing key from a passkey (PRF, then HKDF, then secp256k1)
  in the browser (`web/lib/keys.ts`); the private key never leaves it.
- me: `POST /api/me` updates the display name.
- delete: `DELETE /api/me {"confirm":"delete"}` (fresh session, else 403 `not_fresh`; without the
  word 400 `unconfirmed`) deletes the account (`web/server/auth/forget.ts`): withdraws unpublished
  records it started, deletes its audit rows (by id, and by email for email sign-ins) and the
  person row (sessions, keys, challenges, drafts with their invitations, connected apps cascade),
  then deletes its Connect identity at orangecheck (`oc.connect_deleted`; a claimed one is only
  detached) and mails a receipt (`deletedMail`). Answers `{ok, identity}` and clears the cookie.
  Records, stamps and anchors are untouched. When orangecheck can't be reached it writes
  `oc.connect_left`, and the hourly cron (`forgotten` step, `retryForgotten`) retries for 30 days.
  An identity that finishes provisioning after its account was deleted is deleted at once
  (`connect.ts`). The /key card "Delete your account" (`app/key/DeleteAccount.tsx`) lists the
  person's ventures, open drafts and pending records first; after deleting, the browser lands on
  `/signin?deleted=1`, whose left panel says "Cohold has forgotten you".

## How to reach it

- `/signin` (signed out), `/key` (signed in; signed out it answers 307 to `/signin?next=%2Fkey`).
- Every POST needs `origin: http://localhost:$PORT` and `sec-fetch-site: same-origin`.

## How to check it

Static: `pnpm typecheck`, `pnpm lint`.

Runtime, email code:

```sh
H=(-H "origin: http://localhost:$PORT" -H "sec-fetch-site: same-origin" -H "content-type: application/json")
curl -s "${H[@]}" localhost:$PORT/api/auth/code -d '{"email":"smoke-test@example.com"}'
cat "$MAIL_DIR"/*smoke-test@example.com.txt | tail -5        # the code is in the text
curl -si "${H[@]}" localhost:$PORT/api/auth/verify -d '{"email":"smoke-test@example.com","code":"<code>"}' | grep -i set-cookie
```

Proves it when: the mail file holds a code, and verify answers 200 with a
`__Host-cohold_session` cookie. Note that `__Host-` cookies need https in a browser.

Runtime, keys: the smoke run joins two people by key and, with `SMOKE_ACT=1`, adds a
second key through `/api/keys`. Proves it when it prints `joined: Ada Founder bc1p...` and
the key change step passes.

Runtime, deleting an account: the smoke run's last phase (always on). Ben starts a proposal and
leaves it unsigned, is refused without the word, deletes his account, finds his old cookie answers
401 and the proposal 404, the bundle still verifies with every signature, then joins again with the
same key and `/key` lists the venture under "You sign for". Proves it when it prints `delete: Ben's
account deleted (orangecheck identity: deleted); his unsigned proposal withdrawn; all N signatures
still verify; his key joined again and signs for <name>`. Read back: `select action, detail from
cohold.audit_log where action in ('account.deleted','oc.connect_deleted','oc.connect_left') order
by at desc limit 4`. For an email account, sign in by code, age the session (Gotchas) to see 403
`not_fresh`, then delete: the last file in `$MAIL_DIR` for that address is "Your Cohold account is
deleted.", and no `audit_log` row has that email as `actor`.

Runtime, orangecheck identity: sign in by email code (above) on a local server whose `.env`
has `OCHK_CONNECT_KEY`, open `/key`, wait a few seconds and reload. Proves it when the
"orangecheck" section says "Cohold made you an orangecheck identity, did:oc:…" with "Claim it
at ochk.app". Then delete the person and the identity: `connectDelete({apiKey, userId})` from
`@orangecheck/me-client/server`, then `delete from cohold.people where id = …` (the flow's
cleanup, `forget-venture.ts`, does both for its people and prints `deleted N orangecheck
identities`).

Runtime, orangecheck sign-in: only on https://cohold.space (the token's audience). Click "Sign
in with orangecheck" (with the cookie `cohold_quiet=1` set, so the owner's console doesn't count
it), choose Bitcoin wallet in the popup, sign its message with a throwaway key
(`@orangecheck/bip322` `signMessage`), and the page lands signed in. Before deleting the run's
people, read the full did of every orangecheck account the run made: `people.did_oc`, or for an
identity linked and then unlinked, the `actor` of its `auth.linked_oc` row in `audit_log` (the
cleanup deletes both). The orangecheck lead session keeps the list: send it one summary a day
(each full did a run made, with its wallet where there is one, which were deleted, and which are
kept: only the one Cohold holds, `COHOLD_OC_WALLET_KEY`, and real people's), and message it at once
only when a delete fails or an identity is left behind. A browser flow run makes two identities
through Connect; `forget-venture.ts` deletes them and prints their full dids.

## Gotchas

- Limits: 5 codes per email per hour, 1 per 30 s per asker, 10 joins per IP per hour.
  A 429 body carries `retry_after` in seconds.
- `POST` without the origin and sec-fetch-site headers is refused by `web/proxy.ts`.
- Passkey PRF needs a real browser with a platform authenticator, or Chromium's virtual
  authenticator with PRF (see `tools/site/flow.ts`).
- Every account made on a server with `OCHK_CONNECT_KEY` gets a real orangecheck identity, local
  runs included (they share the production database). Delete it with the account.
- Unit tests: `web/test/oc.test.ts` (the link rules), `web/test/oc-flow.test.ts` (the order of an
  orangecheck sign-in: refusals leave the token unspent, one spend before any write, a racing join
  signs in, a link that changed nothing is refused), `web/test/quiet.test.ts` and
  `web/test/ops.test.ts` (the owner endpoint's signature, freshness and replay checks, suspend,
  the switch, and the user-id hash).
- Every signed-in POST, including `/api/auth/oc/unlink`, `/api/auth/oc/claim` and both challenge
  routes, goes through `readBody`, which demands `Origin` = the site.
- A key join and an orangecheck join each make the account in one write; the loser of a race for
  the same key or identity signs in to the winner's account.
- Linking orangecheck mails the account a notice (`ocLinkedMail`), as adding a key does.
- The "Connecting to orangecheck" overlay goes up from a bubbling `onClick` on the button's
  wrapper, after `SignInWithOrangecheck`'s own click has opened the popup. Raised any earlier (a
  capture handler), it disables the button first, and orangecheck's button returns without
  opening anything: the overlay then spins over no window. `tools/site/shots.ts` clicks it on
  every deploy.
- Suspended accounts (`people.suspended_at`, set from /admin) are refused at every sign-in, and
  while the owner has closed sign-ups no new account is made by any route (`joinClosed`).
- To check the freshness rule, age the session in the database
  (`update cohold.sessions set created_at = now() - interval '11 minutes' where person_id = ...`):
  `/api/keys/challenge`, `/api/keys` and `DELETE /api/me` then answer 403 `not_fresh`.
- Deleting an account never deletes records: forget-venture still removes a smoke venture whose
  founders deleted their accounts (their stamps keep the venture, with `person_id` null).
