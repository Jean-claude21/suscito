-- What a space keeps as files. The bytes are in the store, under the id.
create table files (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 200),
  type text not null check (length(type) between 1 and 100),
  size bigint not null check (size >= 0),
  actor jsonb not null,
  at timestamptz not null default now()
);
create index files_space on files (space_id, at desc);

-- Where it is attached: the application names the kinds.
create table file_places (
  file_id uuid not null references files (id) on delete cascade,
  space_id uuid not null,
  on_kind text not null check (length(on_kind) between 1 and 40),
  on_id text not null check (length(on_id) between 1 and 80),
  -- The order they were given in.
  position bigint generated always as identity,
  at timestamptz not null default now(),
  primary key (file_id, on_kind, on_id)
);
create index file_places_on on file_places (space_id, on_kind, on_id);

alter table files enable row level security;
alter table files force row level security;
alter table file_places enable row level security;
alter table file_places force row level security;
create policy files_space on files using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
create policy file_places_space on file_places using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
