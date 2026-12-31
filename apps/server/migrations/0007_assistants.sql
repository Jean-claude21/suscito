-- The assistants a person let in, each for one company. A token is only kept as its print.
create table assistants (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  company_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  -- Where it sends back once allowed; none for a key.
  host text check (length(host) <= 200),
  level text not null check (level in ('read', 'propose', 'write')),
  code_hash text unique,
  code_until timestamptz,
  challenge text,
  sent_to text,
  access_hash text unique,
  -- None: a key, open until it is taken away.
  access_until timestamptz,
  refresh_hash text unique,
  -- The one before stays good until the new one is used: an answer may be lost on the way.
  refresh_before text,
  refresh_until timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  -- Who leaves the company takes their assistants with them.
  foreign key (company_id, account_id) references members (company_id, account_id) on delete cascade
);
create index assistants_mine on assistants (company_id, account_id, created_at);
create index assistants_before on assistants (refresh_before) where refresh_before is not null;
alter table assistants enable row level security;
alter table assistants force row level security;
create policy assistants_system on assistants using (kete_system()) with check (kete_system());
