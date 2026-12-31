-- What each person wants to be told, where and when. Nothing here: as it always was.
create table notice_wishes (
  person uuid primary key references accounts (id) on delete cascade,
  wishes jsonb,
  hours jsonb,
  -- The address of a room opens it to whoever has it: sealed.
  room text,
  room_kind text,
  room_name text not null default '',
  room_failed_at timestamptz,
  check ((room is null) = (room_kind is null))
);
alter table notice_wishes enable row level security;
alter table notice_wishes force row level security;
create policy notice_wishes_system on notice_wishes using (kete_system()) with check (kete_system());

-- What came out of hours, until they open. One by subject: the last word counts.
create table notices_held (
  id uuid primary key default gen_random_uuid(),
  person uuid not null references accounts (id) on delete cascade,
  space_id uuid not null references companies (id) on delete cascade,
  subject text not null,
  notice jsonb not null,
  due_at timestamptz not null,
  at timestamptz not null default clock_timestamp(),
  unique (person, space_id, subject)
);
create index notices_held_due on notices_held (due_at);
alter table notices_held enable row level security;
alter table notices_held force row level security;
create policy notices_held_system on notices_held using (kete_system()) with check (kete_system());
