-- orangecheck (docs/DECISIONS.md D17). Every account gets an orangecheck identity through Connect,
-- made from the person's random id alone; it is kept apart from did_oc, the identity someone signs
-- in with, because a Connect identity never signs in. A session started by orangecheck sign-in
-- keeps its token's revocation handle, audience and issue time, so "sign out everywhere" at
-- orangecheck can end it.
alter table cohold.people
  add column did_connect      text unique,
  add column connect_tries    integer not null default 0,
  add column connect_tried_at timestamptz;

alter table cohold.sessions
  add column oc_rh  text,
  add column oc_aud text,
  add column oc_iat bigint;
