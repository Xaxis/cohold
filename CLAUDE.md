# Cohold

Bitcoin-native, non-custodial ownership and governance for ventures. One signed charter binds
everyone; the cap table and votes are folds over signed records anyone can verify.

## Layout

- `protocol/`: the rules, pure TS. `fold.ts` is the heart: records → `VentureState` at a height.
  Every change here needs a test in `protocol/test/` (unit, and properties for invariants).
- `verify/cli.ts`: the independent verifier. It must only use `@cohold/protocol`, never `web/`.
- `web/`: Next.js 16 app. `server/register/store.ts` stores records exactly as signed and folds
  them; `server/register/anchors.ts` handles OpenTimestamps. Browser keys: `web/lib/keys.ts`
  (passkey PRF → HKDF → secp256k1; the private key never leaves the browser).
- `docs/`: specs, decisions, threat model. Keep them in step with `protocol/`.

## Rules

- The repo is public. Never name the owner's other projects, machine paths or personal email in it.
  A local pre-commit hook enforces this.
- Record bytes are canonical JSON + one LF; a record's id is their SHA-256. Changing anything that
  affects bytes, ids, the fold or the state root breaks every existing signature or root: treat it
  as a protocol version change.
- Migrations: `pnpm --filter @cohold/web migrate` runs through the session pooler (port 5432) only.
  Never run `set` or other session state through the transaction pooler (6543).
- Deploy: `tools/site/deploy.sh` (archives HEAD, deploys to Vercel project `cohold`, proves it live).
- Checks: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `node web/scripts/smoke.ts <origin> <name>`.
