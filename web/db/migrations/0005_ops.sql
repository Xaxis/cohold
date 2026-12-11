-- The owner's operations console signs each request to /api/owner with a fresh nonce
-- (web/server/ops.ts). A nonce is kept until its request could no longer be fresh, so a captured
-- request can't be sent again, on any server.
create table cohold.used_nonces (
  nonce      text        primary key,
  expires_at timestamptz not null
);
