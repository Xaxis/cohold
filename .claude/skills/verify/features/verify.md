# Verifier and protocol

Anyone can check a venture without trusting Cohold: in the browser, with the CLI, or with
the `@cohold/protocol` package the server itself uses.

<!-- covers: page:/verify, cli:cohold-verify, export:@cohold/protocol -->

## Sub-features

- browser: `/verify` with nothing to check offers "Try it on Demo Co.", which runs the demo at
  once. It takes a venture link or a bundle file, checks every signature and anchor in
  the browser, and shows both folds and their state roots. The four checks are always shown as a
  pipeline (`main ol li`, exactly four: the browser flow counts them). The result is the venture
  as a certificate stamped "Confirmed by Bitcoin", the "State root" card with its seal, and the
  details.
- cli: `node verify/cli.ts <origin>/v/<slug>` (or a bundle file; `--headers <esplora url>`
  for your own node). It imports only `@cohold/protocol`, never `web/`.
- headers: anchors are checked against block headers that two explorers must agree on, each
  with real proof of work (`protocol/src/anchors.ts`).
- protocol: `protocol/src/index.ts` exports the records, canonical JSON, signing, the fold,
  needs, lint, explain and redline, vesting, the state root and bundle verification.

## How to reach it

- `/verify` (linked from every venture page); `pnpm verify <url>`; `import { fold } from "@cohold/protocol"`.

## How to check it

Static: `pnpm test` covers the protocol (`protocol/test/*.test.ts`, including the spec
vectors in `protocol/vectors/` and real mainnet headers in `anchors.test.ts`).

Runtime:

```sh
node verify/cli.ts http://localhost:$PORT/v/demo-co; echo "exit $?"
```

Proves it when: it prints `records: N, signatures: M, anchored: K`, one line per
signature (`anchored in block ...` or `unanchored (...)`), "Confirmed by Bitcoin as of
block ..." and "Counting signatures still waiting for an anchor" with a state root each,
and exits 0. The browser verifier on the same link shows the same two state roots.

## Gotchas

- Fresh signatures read `unanchored (the proof reaches no Bitcoin block yet)` for an hour
  or more: OpenTimestamps calendars commit, then a block must confirm.
- `block headers could not be read or checked (... the header sources disagree)` means
  the explorers returned different headers: retry, or pass `--headers` with your own node.
- Changing anything that affects record bytes, ids, the fold or the state root breaks
  every existing signature or root: regenerate vectors with `node protocol/scripts/vectors.ts`
  and treat it as a protocol version change.
