-- Connected apps: OAuth 2.1 for the MCP server at /mcp (web/server/mcp/oauth.ts). An app registers
-- itself (RFC 7591), a person allows it on /oauth/authorize, and the app trades a one-use code
-- (PKCE S256) for an access token that lasts an hour and a refresh token that rotates on each use.
-- Only the SHA-256 of a code or token is stored, so reading these tables never yields one that
-- works. A grant is one person's permission for one app: ending it ends every token it issued.
-- Everything here goes when its person or app does.

create table cohold.oauth_clients (
  id            text        primary key,
  name          text        not null,
  redirect_uris text[]      not null,
  ip_prefix     text,
  created_at    timestamptz not null default now()
);

create table cohold.oauth_grants (
  id          text        primary key,
  client_id   text        not null references cohold.oauth_clients (id) on delete cascade,
  person_id   text        not null references cohold.people (id) on delete cascade,
  scope       text[]      not null,
  resource    text,
  -- Allowed from a session that began with orangecheck sign-in: "sign out everywhere" there ends
  -- this grant too (web/server/auth/oc-ended.ts).
  oc_rh       text,
  oc_aud      text,
  oc_iat      bigint,
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  revoked_at  timestamptz,
  revoked_why text
);
create index oauth_grants_person on cohold.oauth_grants (person_id);
create index oauth_grants_client on cohold.oauth_grants (client_id);

create table cohold.oauth_codes (
  hash         text        primary key,
  client_id    text        not null references cohold.oauth_clients (id) on delete cascade,
  person_id    text        not null references cohold.people (id) on delete cascade,
  redirect_uri text        not null,
  challenge    text        not null,
  scope        text[]      not null,
  resource     text,
  oc_rh        text,
  oc_aud       text,
  oc_iat       bigint,
  expires_at   timestamptz not null,
  -- Kept after use, so a second use is seen and ends the grant the first one made.
  used_at      timestamptz,
  grant_id     text        references cohold.oauth_grants (id) on delete cascade,
  created_at   timestamptz not null default now()
);

create table cohold.oauth_tokens (
  hash       text        primary key,
  grant_id   text        not null references cohold.oauth_grants (id) on delete cascade,
  kind       text        not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  -- A refresh token is spent once; a second use ends its grant.
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index oauth_tokens_grant on cohold.oauth_tokens (grant_id);
