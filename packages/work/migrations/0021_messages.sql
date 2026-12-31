alter table messages
  -- Records joined to it. Only their ids: their names are read by whoever may see them.
  add column records uuid[] not null default '{}' check (cardinality(records) <= 5),
  add column edited_at timestamptz,
  -- Taken back by whoever said it: nothing of it is kept but its place.
  add column gone_at timestamptz,
  add constraint messages_gone check (gone_at is null or (text = '' and piece is null and vote is null
    and pinned is null and records = '{}'));
-- A person made the agent stop.
alter table runs add column stopped jsonb check (jsonb_typeof(stopped) = 'object');
