-- How each one likes to read a list: its order and its columns. It changes nothing for anybody else.
create table looks (
  space_id uuid not null references companies (id) on delete cascade,
  account_id uuid not null references accounts (id) on delete cascade,
  -- Where: a page, a view or a model. What is gone leaves a line that nobody reads.
  place text not null check (place ~ '^(page|view|model):[0-9a-f-]{36}$'),
  look jsonb not null check (jsonb_typeof(look) = 'object'),
  kept_at timestamptz not null default now(),
  primary key (space_id, account_id, place)
);
alter table looks enable row level security;
alter table looks force row level security;
create policy looks_space on looks using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
