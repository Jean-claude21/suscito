-- What one wants to reach, and who answers for it.
create table goals (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  -- Where it is kept, as the application names it.
  place_kind text not null check (place_kind ~ '^[a-z][a-z_]{0,19}$'),
  place_id uuid not null,
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  -- The figures nobody counts: each with who wrote it and when.
  hands jsonb not null default '{}' check (jsonb_typeof(hands) = 'object'),
  paused boolean not null default false,
  created_at timestamptz not null default now()
);
create index goals_place on goals (space_id, place_kind, place_id, created_at);

-- Its figure, once a day at most, on the days it moved.
create table goal_points (
  goal_id uuid not null references goals (id) on delete cascade,
  space_id uuid not null,
  day date not null,
  value numeric not null,
  primary key (goal_id, day)
);

-- What is answered to it, and what was decided then.
create table goal_words (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references goals (id) on delete cascade,
  space_id uuid not null,
  position bigint generated always as identity,
  who text not null check (length(who) between 1 and 80),
  how text not null check (how in ('yes', 'if', 'no', 'kept', 'changed', 'paused')),
  text text not null default '' check (length(text) <= 1000),
  at timestamptz not null default now()
);
create index goal_words_goal on goal_words (goal_id, position);

alter table goals enable row level security;
alter table goals force row level security;
create policy goals_space on goals using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table goal_points enable row level security;
alter table goal_points force row level security;
create policy goal_points_space on goal_points using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table goal_words enable row level security;
alter table goal_words force row level security;
create policy goal_words_space on goal_words using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
