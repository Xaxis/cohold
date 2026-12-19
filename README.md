# Cohold

Own what you back. Govern what you own. Verify all of it.

Cohold is where a venture's ownership lives. Founders and everyone who backs them sign one
charter. The cap table is built from signed records. Votes are weighted by shares and count
themselves. Every record is signed with a Bitcoin key and timestamped on Bitcoin, so anyone can
rebuild the venture from public data and check it without trusting Cohold.

Live at [cohold.space](https://cohold.space). Claude, ChatGPT and any MCP app can connect to it at
`https://cohold.space/mcp`: they read ventures and prepare records, and only their owners sign them
([how to connect](https://cohold.space/connect)).

## What's here

| Path | What it is |
|---|---|
| `protocol/` | The rules: record formats, canonical bytes, signatures (OC Stamp, BIP-322), vesting by block height, the fold that turns records into a cap table, seats and tallies, charter plain-language rendering and lint. Pure TypeScript, no I/O. |
| `verify/` | `cohold-verify`, the independent command-line verifier. |
| `web/` | The app at cohold.space (Next.js). It runs the same protocol code on the server and in your browser. |
| `docs/` | Specs, decisions, threat model, legal open questions, research. |

## Verify a venture yourself

```sh
pnpm install
node verify/cli.ts https://cohold.space/v/<venture>
```

It downloads the venture's records, verifies every signature and every OpenTimestamps proof
against Bitcoin block headers (mempool.space by default; pass `--headers` to use your own node's
Esplora API), then prints the cap table, founder seats, votes and the state root. The venture page
shows the same root, computed in your browser.

## Develop

Node 24, pnpm 10.

```sh
pnpm install
pnpm test        # protocol, property and web unit tests
pnpm typecheck
pnpm lint
pnpm dev         # web on http://localhost:4710 (needs .env, see web/server/env.ts)
node --env-file=.env web/scripts/smoke.ts http://localhost:4710 "Smoke Test Co."   # the whole flow over HTTP
```

## License

MIT. See `LICENSE`.
