-- The devices on which a person is told of what awaits them, in whatever space it happens.
create table push_devices (
  id uuid primary key default gen_random_uuid(),
  person text not null check (length(person) between 1 and 80),
  -- Given by the browser: where to send, and what to seal it with.
  endpoint text not null unique check (length(endpoint) between 1 and 2000),
  keys jsonb not null,
  -- What tells it from the others of the person.
  name text not null default '' check (length(name) <= 80),
  at timestamptz not null default now(),
  -- The last time something reached it.
  reached_at timestamptz
);
create index push_devices_person on push_devices (person, at);
alter table push_devices enable row level security;
alter table push_devices force row level security;
-- A person is not in one space: only the server itself reads this, for whoever asks.
create policy push_devices_system on push_devices using (kete_system()) with check (kete_system());
