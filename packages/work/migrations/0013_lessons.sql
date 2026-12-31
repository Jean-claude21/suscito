-- What agents keep in mind, each accepted by a person.
create table lessons (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  position bigint generated always as identity,
  -- Whose it is. Null: every agent of the space.
  agent_id uuid references agents (id),
  text text not null check (length(text) between 1 and 500),
  -- What made it come.
  because text not null default '' check (length(because) <= 500),
  -- The matter held something from outside.
  outside boolean not null default false,
  state text not null check (state in ('proposed', 'kept', 'refused', 'forgotten', 'replaced')),
  -- Who said it first.
  actor jsonb not null,
  run_id uuid references runs (id),
  case_id uuid references cases (id),
  instead_of uuid references lessons (id),
  decided_by jsonb,
  decided_at timestamptz,
  at timestamptz not null default now()
);
-- The same thing is kept once.
create unique index lessons_kept on lessons
  (space_id, coalesce(agent_id, '00000000-0000-0000-0000-000000000000'), kete_fold(text))
  where state = 'kept';
create index lessons_open on lessons (space_id, state, position);
alter table lessons enable row level security;
alter table lessons force row level security;
create policy lessons_space on lessons using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

alter table requests drop constraint requests_kind_check;
alter table requests add constraint requests_kind_check
  check (kind in ('action', 'question', 'result', 'change', 'trouble', 'lesson'));
