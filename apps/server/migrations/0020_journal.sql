-- What was set in the company: by whom, on what. The names are those of that day: what is gone keeps one.
create table journal (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references companies (id) on delete cascade,
  at timestamptz not null default now(),
  actor jsonb not null,
  -- agent, step, team, project, right, member, absence, app, mailbox, service, skill
  what text not null check (length(what) between 1 and 40),
  did text not null check (length(did) between 1 and 40),
  on_id text,
  name text not null default '' check (length(name) <= 300),
  detail jsonb not null default '{}' check (jsonb_typeof(detail) = 'object')
);
create index journal_when on journal (space_id, at desc, id desc);
alter table journal enable row level security;
alter table journal force row level security;
create policy journal_space on journal using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
