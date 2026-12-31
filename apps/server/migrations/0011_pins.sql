-- What someone keeps at hand in the menu of a company. One line each: two screens never undo one another.
create table pins (
  space_id uuid not null references companies (id) on delete cascade,
  account_id uuid not null references accounts (id) on delete cascade,
  kind text not null check (kind in ('talk', 'agent', 'person', 'team', 'board', 'model')),
  target uuid not null,
  pinned_at timestamptz not null default clock_timestamp(),
  primary key (space_id, account_id, kind, target)
);
alter table pins enable row level security;
alter table pins force row level security;
create policy pins_space on pins using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
