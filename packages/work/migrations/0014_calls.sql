-- A pass spoken aloud with a person, held by the application itself: no machine ever takes it.
alter table runs add column call boolean not null default false;

-- What the voice was used for, to keep it within what a company may use.
create table voice_uses (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  person text not null,
  -- The call; null for something dictated.
  run_id uuid unique references runs (id) on delete cascade,
  seconds integer not null default 0 check (seconds >= 0),
  at timestamptz not null default now()
);
create index voice_uses_at on voice_uses (space_id, at);
alter table voice_uses enable row level security;
alter table voice_uses force row level security;
create policy voice_uses_space on voice_uses using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
