-- What an installation brought, so that it can be shown, then taken away.
create table apps (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  about text not null default '' check (length(about) <= 1000),
  -- [{ kind, id }], in the order it was made. What was already there and reused is not in it.
  made jsonb not null check (jsonb_typeof(made) = 'array'),
  installed_by text not null check (length(installed_by) between 1 and 80),
  created_at timestamptz not null default now()
);
create index apps_space on apps (space_id, created_at);
alter table apps enable row level security;
alter table apps force row level security;
create policy apps_space on apps using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
