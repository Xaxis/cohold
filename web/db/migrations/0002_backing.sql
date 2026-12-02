-- Patronage and Cosign imports. A patron's gift goes straight from their wallet to the founders'
-- own Lightning provider; Cohold keeps the invoice and, when the provider can show it, the
-- preimage that proves payment. Gifts buy no shares and no say.

alter table cohold.ventures
  add column lightning_set_by   text        references cohold.people (id) on delete set null,
  add column lightning_set_at   timestamptz,
  add column cosign_slug        text,
  add column cosign_title       text,
  add column cosign_goal_sats   bigint,
  add column cosign_settled_sats bigint,
  add column cosign_imported_at timestamptz;

alter table cohold.supporters
  drop constraint supporters_venture_did_oc_key,
  add column kinds        text[]      not null default '{}',
  add column external_id  text,
  add column status       text        not null default 'imported'
    check (status in ('imported', 'open', 'paid', 'received', 'expired')),
  add column invoice      text,
  add column payment_hash text        unique check (payment_hash ~ '^[0-9a-f]{64}$'),
  add column verify_url   text,
  add column preimage     text        check (preimage ~ '^[0-9a-f]{64}$'),
  add column expires_at   timestamptz,
  add column checked_at   timestamptz,
  add column paid_at      timestamptz,
  add constraint supporters_external unique (venture, source, external_id),
  add constraint supporters_patron check (source <> 'patron' or (invoice is not null and payment_hash is not null));

create index supporters_venture on cohold.supporters (venture, status, created_at desc);
