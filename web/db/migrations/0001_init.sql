-- Cohold's own tables. The register itself is the records and their stamps: everything else here
-- is convenience (who is signed in, drafts, invites) or a cache of what can be recomputed.

-- Sign-in: email codes, limits, sessions (the owner's shared pattern).
create table cohold.auth_codes (
  email_key  text        not null,
  asker      text        not null,
  mac        text        not null,
  expires_at timestamptz not null,
  tries      integer     not null default 0,
  primary key (email_key, asker)
);

create table cohold.rate_limits (
  bucket   text        primary key,
  count    integer     not null,
  reset_at timestamptz not null
);

create table cohold.people (
  id           text        primary key,
  -- Either may be missing: someone can sign in by email, by orangecheck, or both once linked.
  email        text        unique,
  did_oc       text        unique,
  display_name text        not null default '' check (length(display_name) <= 80),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table cohold.sessions (
  id         text        primary key,
  token_hash text        not null unique,
  person_id  text        not null references cohold.people (id) on delete cascade,
  email      text,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now(),
  idle_until timestamptz not null,
  ends_at    timestamptz not null,
  user_agent text,
  ip_prefix  text
);
create index sessions_person on cohold.sessions (person_id);

create table cohold.audit_log (
  id     bigserial   primary key,
  at     timestamptz not null default now(),
  actor  text,
  action text        not null,
  detail jsonb
);

-- An orangecheck sign-in token is accepted once: its jti is kept until it expires.
create table cohold.oc_tokens (
  jti        text        primary key,
  expires_at timestamptz not null
);

-- One-time statements a key signs: to prove control when added, or to sign in with it.
create table cohold.challenges (
  id         text        primary key,
  purpose    text        not null check (purpose in ('add_key', 'sign_in')),
  person_id  text        references cohold.people (id) on delete cascade,
  statement  text        not null,
  expires_at timestamptz not null
);

-- Signing keys. An address belongs to one person. The private key never reaches the server:
-- a passkey key is derived in the browser from the passkey's PRF output.
create table cohold.keys (
  address       text        primary key,
  person_id     text        not null references cohold.people (id) on delete cascade,
  kind          text        not null check (kind in ('passkey', 'device', 'wallet')),
  credential_id text,
  label         text        not null default '' check (length(label) <= 60),
  statement     text        not null,
  signature     text        not null,
  created_at    timestamptz not null default now()
);
create index keys_person on cohold.keys (person_id);

-- A venture before it exists: the charter builder's working copy.
create table cohold.drafts (
  id         text        primary key,
  owner_id   text        not null references cohold.people (id) on delete cascade,
  data       jsonb       not null,
  status     text        not null default 'editing'
             check (status in ('editing', 'signing', 'formed', 'abandoned')),
  record_id  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index drafts_owner on cohold.drafts (owner_id);

-- Invitations to co-found a draft, or to accept shares in a venture.
create table cohold.invites (
  token_hash  text        primary key,
  draft_id    text        references cohold.drafts (id) on delete cascade,
  venture     text,
  email       text        not null,
  role        text        not null check (role in ('founder', 'holder')),
  invited_by  text        references cohold.people (id) on delete set null,
  person_id   text        references cohold.people (id) on delete set null,
  address     text,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
create index invites_draft on cohold.invites (draft_id);
create index invites_person on cohold.invites (person_id);

-- The register: records exactly as signed. `body` is the record's bytes (canonical JSON + LF).
-- A record is published once every signature it needs is in; until then it is collecting.
create table cohold.records (
  id           text        primary key check (id ~ '^[0-9a-f]{64}$'),
  venture      text        not null check (venture ~ '^[0-9a-f]{64}$'),
  type         text        not null,
  body         text        not null,
  needs        text[]      not null default '{}',
  created_by   text        references cohold.people (id) on delete set null,
  created_at   timestamptz not null default now(),
  published_at timestamptz,
  withdrawn_at timestamptz
);
create index records_venture on cohold.records (venture, created_at);

-- Each signature: an OC Stamp envelope. `digest` is what gets anchored (records.ts).
create table cohold.stamps (
  record_id  text        not null references cohold.records (id) on delete cascade,
  address    text        not null,
  stamp_id   text        not null,
  digest     text        not null unique,
  envelope   jsonb       not null,
  person_id  text        references cohold.people (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (record_id, address, stamp_id)
);

-- OpenTimestamps proofs for signature digests, upgraded until a block confirms them.
create table cohold.anchors (
  digest       text        primary key,
  -- The OtsProof as @orangecheck/stamp-ots keeps it: base64 proof plus the calendars that hold it.
  ots          jsonb       not null,
  status       text        not null check (status in ('pending', 'confirmed')),
  height       integer,
  block_hash   text,
  submitted_at timestamptz not null default now(),
  checked_at   timestamptz
);
create index anchors_pending on cohold.anchors (checked_at) where status = 'pending';

-- A formed venture's directory entry. Everything that matters is in its records.
create table cohold.ventures (
  id                text        primary key,
  slug              text        not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name              text        not null,
  tagline           text        not null default '' check (length(tagline) <= 140),
  draft_id          text,
  listed            boolean     not null default true,
  lightning_address text,
  formed_at         timestamptz not null default now()
);

-- People who back a venture without owning it: imported OC Cosign supporters and patrons.
create table cohold.supporters (
  id          text        primary key,
  venture     text        not null references cohold.ventures (id) on delete cascade,
  name        text        not null check (length(name) <= 80),
  did_oc      text,
  person_id   text        references cohold.people (id) on delete set null,
  source      text        not null check (source in ('cosign', 'patron')),
  amount_sats bigint,
  note        text        not null default '' check (length(note) <= 280),
  created_at  timestamptz not null default now(),
  unique (venture, did_oc)
);
