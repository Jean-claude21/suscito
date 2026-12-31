-- What is tried for a goal, with how one will know written before.
create table bets (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  -- The goal may go; what was learned stays, where it was learned.
  goal_id uuid references goals (id) on delete set null,
  goal_text text not null,
  place_kind text not null check (place_kind ~ '^[a-z][a-z_]{0,19}$'),
  place_id uuid not null,
  state text not null check (state in ('asked', 'running', 'done', 'refused')),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  by jsonb not null check (jsonb_typeof(by) = 'object'),
  seen jsonb not null default '[]' check (jsonb_typeof(seen) = 'array'),
  before jsonb,
  hands jsonb not null default '{}' check (jsonb_typeof(hands) = 'object'),
  started date,
  put jsonb not null default '[]' check (jsonb_typeof(put) = 'array'),
  closed jsonb,
  follows uuid references bets (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((state in ('running', 'done')) = (started is not null)),
  check ((state = 'done') = (closed is not null))
);
create index bets_goal on bets (goal_id, created_at);
create index bets_space on bets (space_id, state, created_at);

-- What is seen outside, and where it was seen: never an order.
create table goal_signs (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  goal_id uuid not null references goals (id) on delete cascade,
  kind text not null check (kind in ('lost', 'asked', 'risk')),
  text text not null check (length(text) between 1 and 300),
  source text not null check (length(source) between 1 and 300),
  record uuid,
  by jsonb not null check (jsonb_typeof(by) = 'object'),
  day date not null,
  bet_id uuid references bets (id) on delete set null,
  created_at timestamptz not null default now()
);
create index goal_signs_goal on goal_signs (goal_id, created_at);

-- What was decided when all was looked at together.
create table goal_reviews (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  place_kind text not null check (place_kind ~ '^[a-z][a-z_]{0,19}$'),
  place_id uuid not null,
  day date not null,
  by text not null check (length(by) between 1 and 80),
  text text not null check (length(text) between 1 and 5000),
  figures jsonb not null default '{}' check (jsonb_typeof(figures) = 'object'),
  created_at timestamptz not null default now()
);
create index goal_reviews_place on goal_reviews (space_id, place_kind, place_id, created_at desc);

alter table bets enable row level security;
alter table bets force row level security;
create policy bets_space on bets using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table goal_signs enable row level security;
alter table goal_signs force row level security;
create policy goal_signs_space on goal_signs using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table goal_reviews enable row level security;
alter table goal_reviews force row level security;
create policy goal_reviews_space on goal_reviews using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
