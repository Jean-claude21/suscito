-- Several places where a person's agents think: their own machines, or a sandbox given to them.
alter table machines drop constraint machines_pkey;
alter table machines add column id uuid primary key default gen_random_uuid();
alter table machines add column name text not null default 'Machine' check (length(name) between 1 and 60);
alter table machines add column kind text not null default 'own' check (kind in ('own', 'sandbox'));
-- How the host of the sandbox calls it. Nothing until it exists there.
alter table machines add column host_id text;
create index machines_account on machines (account_id);
-- One sandbox per person, even asked twice at the same moment.
create unique index machines_sandbox on machines (account_id) where kind = 'sandbox';
