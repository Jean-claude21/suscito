-- Who stands in for whom, from when, until when. One at a time for each person.
create table absences (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references companies (id) on delete cascade,
  account_id uuid not null references accounts (id) on delete cascade,
  stand_in uuid not null references accounts (id) on delete cascade check (stand_in <> account_id),
  from_day date,
  until_day date check (until_day is null or from_day is null or until_day >= from_day),
  -- The same, where the person lives. No end: until they say they are back.
  begins_at timestamptz not null,
  ends_at timestamptz check (ends_at > begins_at),
  began_at timestamptz,
  ended_at timestamptz,
  -- They have read what was decided for them.
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index absences_one on absences (space_id, account_id) where ended_at is null;
create index absences_stand on absences (space_id, stand_in) where ended_at is null;
create index absences_due on absences (begins_at, ends_at) where ended_at is null;
alter table absences enable row level security;
alter table absences force row level security;
create policy absences_space on absences using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

insert into absences (space_id, account_id, stand_in, begins_at, began_at)
  select m.company_id, m.account_id, m.replaced_by, now(), now() from members m
  where m.replaced_by is not null and m.replaced_by <> m.account_id
    and exists (select 1 from members o where o.company_id = m.company_id and o.account_id = m.replaced_by);
alter table members drop column replaced_by;
