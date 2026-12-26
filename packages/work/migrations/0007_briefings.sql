-- What a person asks an agent to bring them, and when. It is theirs alone.
create table briefings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  person text not null check (length(person) between 1 and 100),
  agent_id uuid not null references agents (id) on delete cascade,
  -- Where it is said: one talk, that lasts.
  case_id uuid not null references cases (id) on delete cascade,
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  at timestamptz not null,
  -- What came after this moment is still to be told.
  since timestamptz not null default now(),
  -- When the agent last looked, and whether it had something to say.
  looked_at timestamptz,
  spoke boolean,
  unique (space_id, person, agent_id)
);
create index briefings_at on briefings (at);
alter table briefings enable row level security;
alter table briefings force row level security;
create policy briefings_space on briefings
  using (kete_system() or (space_id = kete_space() and (kete_viewer() is null or person = kete_viewer())))
  with check (kete_system() or space_id = kete_space());

alter table runs
  add column briefing_id uuid references briefings (id) on delete set null,
  add column since timestamptz;
create index runs_briefing on runs (briefing_id) where briefing_id is not null;

-- What the person thought of it. Null: nothing said.
alter table messages add column useful boolean;
