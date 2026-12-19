# Records and signing

Every change is a record: canonical JSON, named by its SHA-256, collecting the signatures
the rules say it needs, then published.

<!-- covers: page:/r/[id], api:* /api/records* -->

## Sub-features

- create: `POST /api/records {"body"}` parses the body strictly, checks the height against
  the chain tip (non-ballots: tip-12 to tip+1), refuses a register entry that does not extend
  the current head (409), rehearses the fold and refuses what could never count (422), and
  rate-limits (60 per person, 600 per venture, per hour). Answers `{id, needs}`.
- stamp: `POST /api/records/<id>/stamps {"envelope"}` adds one OC Stamp (BIP-322); the
  digest goes to OpenTimestamps; the record publishes once its needs are met. Only a key the record
  asks for may sign (`canSign`): any other answers 403, and a group already met takes no more. A
  retried signature answers 200 and adds nothing, but publishes the record if the first try
  stored the last signature and died before publishing. Posting the body of a withdrawn record again
  answers 409: it stays withdrawn.
- signing page: once your key has signed, the panel reads "Signed" and points at who is left;
  Sign stays disabled while the page reloads, so it can't be sent twice.
- read: `GET /api/records/<id>` answers `{id, venture, body, ...}` (open).
- checkpoints: only the host's witness writes them (cron); `POST /api/records` with a checkpoint
  body answers 403. `/r/<id>` shows one as "A witness checkpoint" listing how many signatures it
  covers.
- signing page: `/r/<id>` shows what the record does, the charter (formation) or the
  redline (amendment), lint findings, and a sign panel. Danger findings need a tick before
  signing. "Exactly what your key signs" shows the stamp message and the record bytes.

## How to reach it

- From a frozen draft, a vote's "Vote" or "Record the result", or `/v/<slug>/act`.
- Directly: `/r/<64-hex id>`.

## How to check it

Static: `pnpm test` (protocol `needs`, `fold`, `bundle` tests), `pnpm typecheck`.

Runtime:

```sh
V=$(curl -s localhost:$PORT/v/demo-co/bundle.json | python3 -c "import json,sys;print(json.load(sys.stdin)['venture'])")
curl -s localhost:$PORT/api/records/$V | head -c 200     # {"id":"<V>","venture":"<V>","body":{"charter":...
curl -s -o /dev/null -w "%{http_code}\n" localhost:$PORT/r/$V    # 200
```

Creating and signing: the smoke run creates and signs a formation, a proposal, two
ballots and a resolution (more with `SMOKE_ACT=1`). Proves it when every step passes and
the final bundle verifies with no problems. With `CRON_SECRET` in the environment it also runs
the cron and prints `witness: 1 checkpoint(s) list all N signatures; a second run signed none`.

## Gotchas

- `/r/<id>` takes the signing time in the browser after it loads; the sign button stays
  disabled until then.
- A 409 "the register moved on" means another entry landed first: rebuild with the new
  `prev`.
- Heights come from `web/server/chain.ts`: the lower of mempool.space's and
  blockstream.info's tips, cached a minute.
