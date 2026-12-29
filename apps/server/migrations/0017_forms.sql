-- The pages of an application opened to people who have no account. The link is given to anyone: it is
-- kept as it is, so that whoever manages may read it again.
create table forms (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references companies (id) on delete cascade,
  app_id uuid not null references apps (id) on delete cascade,
  page_id uuid not null,
  token text not null unique,
  open boolean not null default false,
  form jsonb not null check (jsonb_typeof(form) = 'object'),
  received integer not null default 0,
  last_at timestamptz,
  unique (space_id, page_id)
);
create index forms_app on forms (app_id);
alter table forms enable row level security;
alter table forms force row level security;
create policy forms_space on forms using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
