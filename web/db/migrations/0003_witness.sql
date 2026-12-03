-- The publication witness (docs/DECISIONS.md D16). A witness keeps one chain of checkpoints per
-- venture; two checkpoints after the same one would be public proof that it equivocated. This
-- index makes the second insert fail, so two overlapping cron runs cannot sign both.
create unique index records_checkpoint_chain
  on cohold.records (venture, (coalesce((body::jsonb) ->> 'prev', '')))
  where type = 'checkpoint';
