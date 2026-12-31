-- Questions kept on the base. They hold no record.
create table views (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  model_id uuid not null references models (id),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  -- Who made it. A private one exists for them alone.
  owner text not null check (length(owner) between 1 and 80),
  private boolean not null default false,
  position double precision not null,
  version int not null default 1,
  created_at timestamptz not null default now()
);
create index views_model on views (space_id, model_id, position);

-- Views side by side.
create table boards (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  -- What it is about, as the application names it: nothing, or a team.
  about text check (length(about) <= 80),
  tiles jsonb not null default '[]' check (jsonb_typeof(tiles) = 'array'),
  owner text not null check (length(owner) between 1 and 80),
  private boolean not null default false,
  position double precision not null,
  version int not null default 1,
  created_at timestamptz not null default now()
);
create index boards_space on boards (space_id, position);

alter table views enable row level security;
alter table views force row level security;
alter table boards enable row level security;
alter table boards force row level security;
create policy views_space on views using (kete_system() or (space_id = kete_space()
    and (not private or kete_viewer() is null or owner = kete_viewer())))
  with check (kete_system() or space_id = kete_space());
create policy boards_space on boards using (kete_system() or (space_id = kete_space()
    and (not private or kete_viewer() is null or owner = kete_viewer())))
  with check (kete_system() or space_id = kete_space());
