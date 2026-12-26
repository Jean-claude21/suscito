-- Agents and people gathered for one purpose, with what they share.
create table teams (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  definition jsonb not null,
  created_at timestamptz not null default now()
);
create unique index teams_name on teams (space_id, kete_fold(name));
alter table teams enable row level security;
alter table teams force row level security;
create policy teams_space on teams using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- What one agent worked on, the newest first.
create index runs_agent on runs (agent_id, case_id);
create index cases_agent on cases (agent_id, moved_at desc) where agent_id is not null;
