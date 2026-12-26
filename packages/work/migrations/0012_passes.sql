-- One line per pass, however it ended: a run tried again has several.
create table passes (
  space_id uuid not null,
  run_id uuid not null references runs (id) on delete cascade,
  agent_id uuid not null references agents (id),
  attribution_id uuid references attributions (id),
  -- The program that thought, as its machine names it.
  program text check (length(program) <= 60),
  how text not null check (how in ('done', 'limit', 'failed')),
  problem text check (length(problem) <= 60),
  started_at timestamptz not null,
  ended_at timestamptz not null default now(),
  -- What it consumed, only as the program itself counts it: {total, input, output, cached}.
  used jsonb,
  -- Told twice, it is one.
  primary key (run_id, started_at)
);
create index passes_agent on passes (space_id, agent_id, ended_at);

alter table passes enable row level security;
alter table passes force row level security;
create policy passes_space on passes using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- What is known of those made before.
insert into passes (space_id, run_id, agent_id, attribution_id, how, problem, started_at, ended_at)
select space_id, id, agent_id, attribution_id,
  case when state = 'failed' then 'failed' else 'done' end,
  case when state = 'failed' then left(problem, 60) end, started_at, ended_at
from runs
where agent_id is not null and started_at is not null and ended_at >= started_at
  and state in ('done', 'asked', 'failed', 'skipped');
