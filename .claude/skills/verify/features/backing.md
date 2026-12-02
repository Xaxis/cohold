# Backing

Anyone can back a venture as a patron over Lightning, with proof the gift was paid;
founders set the Lightning address and can import supporters from OC Cosign.

<!-- covers: api:* /api/backings/*, api:* /api/ventures/[slug]/* -->

## Sub-features

- gift: `POST /api/ventures/<slug>/backings {"amount_sats","name","note"}` (open) asks the
  venture's Lightning provider for an invoice, checks its amount and description hash, and
  answers `{id, pr, ...}`. 1 to 10,000,000 sats.
- status: `GET /api/backings/<22-char id>` (open) rechecks LUD-21 verify at most every 3 s:
  `open`, `paid` (a preimage proves it), `received` (founders say so), `expired`.
- received: `POST /api/backings/<id>/received` (founder) marks a gift the provider cannot prove.
- address: `PUT /api/ventures/<slug>/lightning {"address"}` (founder) validates and sets it;
  `""` clears it.
- cosign: `POST /api/ventures/<slug>/cosign {"url"}` (founder) imports a Cosign project's
  cosigners; the project page must mention `<origin>/v/<slug>`.

## How to reach it

- The venture page's Backing section; founders see the tools there.

## How to check it

Static: `pnpm test` (`web/test/lightning.test.ts`: BOLT 11 spec vectors, amount and hash checks).

Runtime: the smoke run with `SMOKE_LIGHTNING=hello@getalby.com SMOKE_COSIGN=https://cosign.ochk.io/projects/<slug>`
sets the address, asks for a 2,100-sat invoice, reads its status, checks signed-out
founder calls answer 401, checks the Cosign refusal names the missing link, then clears
the address. Proves it when it prints
`backing: invoice for 2,100 sats, open until paid; cosign import asks for the link`.

## Gotchas

- Never pay a test invoice. `paid` is proven only by a real preimage.
- Provider requests go through `getJson` (https only, public IPs only, no redirects, 6 s,
  64 KB). A provider on a private address is refused by design.
- Limits: 30 gifts per IP and 300 per venture per hour.
