-- The owner's console (/admin). A suspended person can't sign in and their sessions end; their
-- signed records stay, as every record does. Settings hold the owner's switches: whether new
-- accounts may be made, and a notice shown on every page.
alter table cohold.people add column suspended_at timestamptz;

create table cohold.settings (
  key        text        primary key,
  value      jsonb       not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
