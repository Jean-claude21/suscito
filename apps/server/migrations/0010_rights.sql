-- Who sees what. Nothing here: everyone reads and writes, as before.
create table rights (
  space_id uuid not null references companies (id) on delete cascade,
  -- Everyone, a team, or one person or agent.
  who_kind text not null check (who_kind in ('everyone', 'team', 'one')),
  who_id text not null default '',
  -- The id of a model, `cases`, or `*` for all those that have no rule of their own.
  page text not null check (length(page) between 1 and 40),
  level text not null check (level in ('none', 'read', 'mine', 'write')),
  primary key (space_id, who_kind, who_id, page),
  check ((who_kind = 'everyone') = (who_id = '')),
  check (who_kind <> 'team' or page <> '*'),
  check (page <> 'cases' or level <> 'mine')
);
alter table rights enable row level security;
alter table rights force row level security;
create policy rights_space on rights using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
