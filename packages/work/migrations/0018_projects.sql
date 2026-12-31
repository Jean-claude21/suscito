-- What crosses the teams: people and agents gathered around one aim.
create table projects (
  id uuid primary key,
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  definition jsonb not null,
  created_at timestamptz not null default now()
);
create unique index projects_name on projects (space_id, kete_fold(name));
alter table projects enable row level security;
alter table projects force row level security;
create policy projects_space on projects using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
