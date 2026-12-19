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
  for your own node). It imports only `@cohold/protocol`, never `web/`. It prints the venture id,
  ends "Verified." or "Did not verify.", and exits 1 on a record or signature problem, an anchor
  proof that doesn't check out (`anchorFailures` in the bundle report: it doesn't parse, it names a
  block whose header doesn't match it, the headers lack their work or can't be read), or a witness
  listing signatures the bundle leaves out. A proof still waiting is not a failure: only calendar
  commitments, or a named block the headers don't have yet. The MCP tool `verify_venture` answers
  `match: false` on the same failures. `--at` takes only a block height (exit 2).
- browser failures: the anchor step shows ✕ with the first failure's note, the fold step ✕ when
  the witness shows records withheld; a new check clears the last one's results first, and a
  screen reader hears one line when it starts and ends. A venture's address pasted without
  `https://` works.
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
then "Verified." and exits 0. The browser verifier on the same link shows the same two state
roots. A lying header source makes every anchor fail: `protocol/test/vectors.test.ts` ("an anchor
that doesn't check out is a failure") proves it with the vector's work-less headers, and
`protocol/test/anchors.test.ts` with one real Demo Co. proof and its mainnet header
(`test/mainnet-anchor.json`): it anchors, the same proof for other bytes fails, garbage fails,
and a block the headers don't have yet only waits.

## Gotchas

- Fresh signatures read `unanchored (the proof reaches no Bitcoin block yet)` for an hour
  or more: OpenTimestamps calendars commit, then a block must confirm.
- `block headers could not be read or checked (... the header sources disagree)` means
  the explorers returned different headers: retry, or pass `--headers` with your own node.
- Changing anything that affects record bytes, ids, the fold or the state root breaks
  every existing signature or root: regenerate vectors with `node protocol/scripts/vectors.ts`
  and treat it as a protocol version change.
