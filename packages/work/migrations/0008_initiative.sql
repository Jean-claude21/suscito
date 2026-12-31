-- Between two briefings: when the agent looks next, because something moved. Null: nothing did.
alter table briefings
  add column watch_at timestamptz,
  add column watched_at timestamptz,
  -- It was not useful twice in a row: it stopped by itself.
  add column hushed_at timestamptz;
create index briefings_watch on briefings (watch_at) where watch_at is not null;
alter table runs add column watching boolean not null default false;
