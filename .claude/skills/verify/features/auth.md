# Sign-in and keys

Join or sign in by an emailed code, by signing a challenge with a Bitcoin key, or with
OrangeCheck; then attach more keys to the account.

<!-- covers: page:/signin, page:/key, api:* /api/auth/*, api:* /api/keys*, api:POST /api/me -->

## Sub-features

- code: `POST /api/auth/code {"email"}` mails a code; `POST /api/auth/verify {"email","code"}` signs in.
- key: `POST /api/auth/challenge {}` returns `{id, statement}`; `POST /api/auth/key` with a
  BIP-322 signature of the statement signs in, or joins with `"create":true`.
- oc: `POST /api/auth/oc`, OrangeCheck sign-in; needs `OC_PROJECT_KEY` and `OC_SIGNING_SECRET`.
- signout: `POST /api/auth/signout` clears `__Host-cohold_session`.
- add-key: `POST /api/keys/challenge {}` then `POST /api/keys {challenge,address,signature,kind,label}`.
- passkey keys: `/key` derives a signing key from a passkey (PRF, then HKDF, then secp256k1)
  in the browser (`web/lib/keys.ts`); the private key never leaves it.
- me: `POST /api/me` updates the display name.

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

## Gotchas

- Limits: 5 codes per email per hour, 1 per 30 s per asker, 10 joins per IP per hour.
  A 429 body carries `retry_after` in seconds.
- `POST` without the origin and sec-fetch-site headers is refused by `web/proxy.ts`.
- Passkey PRF needs a real browser with a platform authenticator, or Chromium's virtual
  authenticator with PRF (see `tools/site/flow.ts`).
