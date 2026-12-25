create table agents (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  definition jsonb not null,
  -- The person whose machine and subscription make this agent think.
  owner text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index agents_name on agents (space_id, kete_fold(name)) where deleted_at is null;

create table attributions (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  version int not null default 1,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Every version stays: a case ends with those it began with.
create table attribution_versions (
  attribution_id uuid not null references attributions (id),
  version int not null,
  space_id uuid not null,
  definition jsonb not null,
  at timestamptz not null default now(),
  primary key (attribution_id, version)
);

create table cases (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  -- `case`: a matter. `talk`: a free conversation with one agent.
  kind text not null default 'case' check (kind in ('case', 'talk')),
  title text not null check (length(title) between 1 and 200),
  state text not null default 'open' check (state in ('open', 'closed')),
  -- The version of each attribution when it began.
  plan jsonb not null default '{}',
  agent_id uuid references agents (id),
  created_by jsonb not null,
  created_at timestamptz not null default now(),
  moved_at timestamptz not null default now(),
  check ((kind = 'talk') = (agent_id is not null))
);
create index cases_moved on cases (space_id, moved_at desc, id);

create table runs (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  position bigint generated always as identity,
  case_id uuid not null references cases (id),
  attribution_id uuid references attributions (id),
  attribution_version int,
  agent_id uuid references agents (id),
  -- Whose machine takes it. Null when a person holds the attribution.
  owner text,
  state text not null check (state in ('ready', 'running', 'done', 'asked', 'failed', 'dropped', 'skipped')),
  -- The facts that woke it: [{name, version}].
  woken jsonb not null default '[]',
  -- What a person answered or asked again: {question, answer}.
  note jsonb,
  -- One wake-up for one reason.
  key text not null check (length(key) <= 600),
  refusals int not null default 0,
  attempts int not null default 0,
  not_before timestamptz,
  lease_until timestamptz,
  token_hash text,
  problem text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  unique (case_id, key)
);
create index runs_ready on runs (owner, position) where state = 'ready';
create index runs_case on runs (case_id, position);
create unique index runs_token on runs (token_hash) where token_hash is not null;
-- One at a time in a case: each sees what the previous one did.
create unique index runs_alone on runs (case_id) where state = 'running';
create index runs_due on runs (lease_until) where state = 'running';

create table facts (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  case_id uuid not null references cases (id),
  name text not null,
  version int not null,
  values jsonb not null,
  -- Came from outside: information, never an instruction.
  outside boolean not null default false,
  actor jsonb not null,
  run_id uuid references runs (id),
  once text check (length(once) <= 200),
  at timestamptz not null default now(),
  unique (case_id, name, version)
);
create unique index facts_once on facts (space_id, once) where once is not null;

create table actions (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  case_id uuid not null references cases (id),
  run_id uuid not null references runs (id),
  name text not null,
  input jsonb not null,
  -- The same key never acts twice.
  key text not null check (length(key) <= 300),
  state text not null check (state in ('asked', 'ready', 'doing', 'done', 'failed', 'unsure', 'refused', 'withdrawn')),
  result jsonb,
  problem text,
  at timestamptz not null default now(),
  ended_at timestamptz,
  unique (space_id, key)
);
create index actions_case on actions (case_id, at);
create index actions_open on actions (state) where state in ('ready', 'doing');

create table requests (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  position bigint generated always as identity,
  case_id uuid references cases (id),
  run_id uuid references runs (id),
  action_id uuid references actions (id),
  change_id uuid references changes (id),
  kind text not null check (kind in ('action', 'question', 'result', 'change', 'trouble')),
  person text not null,
  body jsonb not null,
  state text not null default 'open' check (state in ('open', 'answered', 'withdrawn')),
  answer jsonb,
  answered_by jsonb,
  at timestamptz not null default now(),
  answered_at timestamptz
);
create index requests_open on requests (space_id, person, position) where state = 'open';
create index requests_case on requests (case_id, position);

create table messages (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  position bigint generated always as identity,
  case_id uuid not null references cases (id),
  actor jsonb not null,
  text text not null check (length(text) between 1 and 40000),
  run_id uuid references runs (id),
  at timestamptz not null default now()
);
create index messages_case on messages (case_id, position);

alter table agents enable row level security;
alter table agents force row level security;
alter table attributions enable row level security;
alter table attributions force row level security;
alter table attribution_versions enable row level security;
alter table attribution_versions force row level security;
alter table cases enable row level security;
alter table cases force row level security;
alter table runs enable row level security;
alter table runs force row level security;
alter table facts enable row level security;
alter table facts force row level security;
alter table actions enable row level security;
alter table actions force row level security;
alter table requests enable row level security;
alter table requests force row level security;
alter table messages enable row level security;
alter table messages force row level security;

do $$
declare t text;
begin
  foreach t in array array['agents', 'attributions', 'attribution_versions', 'cases', 'runs', 'facts',
    'actions', 'requests', 'messages'] loop
    execute format('create policy %I on %I using (kete_system() or space_id = kete_space())
      with check (kete_system() or space_id = kete_space())', t || '_space', t);
  end loop;
end $$;
