-- Where an application comes from: { from, models }, the key of its file and its tables, as the file
-- names them and as they are here. Null: made here, or before this was kept.
alter table apps add origin jsonb check (jsonb_typeof(origin) = 'object');

-- A company that began from a model: what there is to do first, and the example that came with it.
create table company_starts (
  space_id uuid not null references companies (id) on delete cascade,
  model text not null check (length(model) between 1 and 40),
  name text not null check (length(name) between 1 and 60),
  -- [{ key, title, say, to }], each on a real page.
  first jsonb not null default '[]' check (jsonb_typeof(first) = 'array'),
  -- Those that were opened: what the base cannot tell.
  seen jsonb not null default '[]' check (jsonb_typeof(seen) = 'array'),
  -- The records that were made up, by their id.
  sample jsonb not null default '[]' check (jsonb_typeof(sample) = 'array'),
  begun_by text not null check (length(begun_by) between 1 and 80),
  begun_at timestamptz not null default now(),
  closed_at timestamptz,
  primary key (space_id, model)
);
alter table company_starts enable row level security;
alter table company_starts force row level security;
create policy company_starts_space on company_starts using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
