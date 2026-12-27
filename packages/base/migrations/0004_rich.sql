-- From a chosen step, a record no longer changes.
alter table models add column settled jsonb check (jsonb_typeof(settled) = 'object');

-- The last number given, by field, and by year when each one starts again.
create table serials (
  space_id uuid not null,
  model_id uuid not null references models (id) on delete cascade,
  key text not null,
  period text not null,
  last int not null check (last > 0),
  primary key (space_id, model_id, key, period)
);
alter table serials enable row level security;
alter table serials force row level security;
create policy serials_space on serials using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- Sections made ready by a company, to be placed in any model.
create table blocks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  about text not null default '' check (length(about) <= 200),
  fields jsonb not null check (jsonb_typeof(fields) = 'array'),
  rules jsonb not null default '[]' check (jsonb_typeof(rules) = 'array'),
  created_at timestamptz not null default clock_timestamp()
);
create unique index blocks_name on blocks (space_id, kete_fold(name));
alter table blocks enable row level security;
alter table blocks force row level security;
create policy blocks_space on blocks using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
