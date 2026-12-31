-- The outside services people connected. What opens them is sealed: the key is not in the database.
create table connections (
  id uuid primary key,
  space_id uuid not null,
  -- Whoever connected it: it acts in their name.
  owner text not null check (length(owner) between 1 and 80),
  name text not null check (length(name) between 1 and 80),
  url text not null check (length(url) between 1 and 2000),
  -- waiting: its owner is signing in there. lost: they must sign in again.
  state text not null check (state in ('waiting', 'ready', 'lost')),
  -- For everyone here, or for its owner alone.
  shared boolean not null default false,
  -- The agents that may use it. Null: all of them.
  agents uuid[],
  tools jsonb not null default '[]',
  -- By tool, what was chosen otherwise than the usual.
  rights jsonb not null default '{}',
  secret text not null,
  at timestamptz not null default now()
);
create index connections_space on connections (space_id, at);

create table tool_uses (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  connection_id uuid not null references connections (id) on delete cascade,
  agent text not null,
  tool text not null,
  about text,
  -- done, refused by the service, or failed on the way.
  outcome text not null check (outcome in ('done', 'refused', 'failed')),
  at timestamptz not null default now()
);
create index tool_uses_of on tool_uses (connection_id, at desc);

alter table connections enable row level security;
alter table connections force row level security;
alter table tool_uses enable row level security;
alter table tool_uses force row level security;
create policy connections_space on connections
  using (kete_system() or (space_id = kete_space()
    and (shared or kete_viewer() is null or owner = kete_viewer())))
  with check (kete_system() or space_id = kete_space());
-- Read through its connection: hidden with it.
create policy tool_uses_space on tool_uses
  using (kete_system() or (space_id = kete_space()
    and exists (select 1 from connections c where c.id = connection_id)))
  with check (kete_system() or space_id = kete_space());
