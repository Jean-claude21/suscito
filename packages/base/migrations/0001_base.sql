-- What a space knows: its models, their records, and every change made to them.
create table models (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  description text not null default '' check (length(description) <= 400),
  fields jsonb not null check (jsonb_typeof(fields) = 'array'),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- One name per thing: two live models of a space never share theirs.
create unique index models_name on models (space_id, kete_fold(name)) where deleted_at is null;

create table records (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  model_id uuid not null references models (id),
  title text not null,
  values jsonb not null default '{}' check (jsonb_typeof(values) = 'object'),
  -- Where each value comes from, by field.
  sources jsonb not null default '{}' check (jsonb_typeof(sources) = 'object'),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index records_newest on records (space_id, model_id, created_at desc, id) where deleted_at is null;
create index records_title on records (space_id, kete_fold(title)) where deleted_at is null;

create table changes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  -- The order they were written in, which a clock alone does not give.
  position bigint generated always as identity,
  at timestamptz not null default now(),
  state text not null check (state in ('proposed', 'applied', 'refused', 'undone')),
  actor jsonb not null,
  via text not null check (length(via) between 1 and 40),
  reason text not null default '' check (length(reason) <= 400),
  -- Given by the caller: the same key never writes twice.
  once text check (length(once) <= 200),
  ops jsonb not null,
  effects jsonb not null default '[]',
  decided_by jsonb,
  decided_at timestamptz,
  undone_by jsonb,
  undone_at timestamptz
);
create index changes_order on changes (space_id, position desc);
create unique index changes_once on changes (space_id, once) where once is not null;
create index changes_waiting on changes (space_id, position) where state = 'proposed';
create index changes_effects on changes using gin (effects jsonb_path_ops);

alter table models enable row level security;
alter table models force row level security;
alter table records enable row level security;
alter table records force row level security;
alter table changes enable row level security;
alter table changes force row level security;

create policy models_space on models using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
create policy records_space on records using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
create policy changes_space on changes using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
