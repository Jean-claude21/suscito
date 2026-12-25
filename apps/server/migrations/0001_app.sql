-- People, their companies and their machines. Read by the application alone (system scope): what
-- belongs to a company's work lives in the modules, inside its space.
create table accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) <= 254),
  name text not null check (length(name) between 1 and 80),
  password_hash text not null,
  locale text not null default 'fr' check (locale in ('fr', 'en')),
  terms_version text not null,
  terms_accepted_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index accounts_email on accounts (lower(email));

-- Only the SHA-256 of any token is kept: a leaked table opens nothing.
create table sessions (
  token_hash text primary key,
  account_id uuid not null references accounts (id) on delete cascade,
  expires_at timestamptz not null
);
create table password_resets (
  token_hash text primary key,
  account_id uuid not null references accounts (id) on delete cascade,
  expires_at timestamptz not null
);

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  -- The address messages arrive at, from any tool that can call a page.
  door_hash text unique,
  created_at timestamptz not null default now()
);
create table members (
  company_id uuid not null references companies (id) on delete cascade,
  account_id uuid not null references accounts (id) on delete cascade,
  role text not null check (role in ('admin', 'member', 'reader')),
  -- Away: who receives their requests until they are back.
  replaced_by uuid references accounts (id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (company_id, account_id)
);
create index members_account on members (account_id);
create table invitations (
  token_hash text primary key,
  company_id uuid not null references companies (id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'member', 'reader')),
  expires_at timestamptz not null
);

-- One machine per person: it holds their subscription, never this server.
create table machines (
  account_id uuid primary key references accounts (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  problem text
);

do $$
declare t text;
begin
  foreach t in array array['accounts', 'sessions', 'password_resets', 'companies', 'members',
    'invitations', 'machines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy %I on %I using (kete_system()) with check (kete_system())',
      t || '_system', t);
  end loop;
end $$;

-- The work of a company reads who replaces whom, inside its own space only.
create policy members_space on members for select using (company_id = kete_space());
