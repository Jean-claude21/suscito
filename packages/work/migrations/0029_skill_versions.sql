-- A skill as it was each time: who changed it, and why.
alter table skills add column version int not null default 1;
create table skill_versions (
  space_id uuid not null,
  skill_id uuid not null references skills (id) on delete cascade,
  version int not null,
  name text not null,
  about text not null,
  text text not null,
  -- Null: from before versions were kept.
  actor jsonb,
  because text not null default '' check (length(because) <= 500),
  -- The version it went back to.
  back int,
  at timestamptz not null default now(),
  primary key (skill_id, version)
);
select set_config('kete.scope', 'system', true);
insert into skill_versions (space_id, skill_id, version, name, about, text, at)
  select space_id, id, 1, name, about, text, created_at from skills;

-- Which skill was opened for which work, as it was then.
create table skill_uses (
  space_id uuid not null,
  run_id uuid not null references runs (id) on delete cascade,
  skill_id uuid not null references skills (id) on delete cascade,
  version int not null,
  at timestamptz not null default now(),
  primary key (run_id, skill_id)
);
create index skill_uses_skill on skill_uses (skill_id, at desc);

-- What an agent wrote in a record during a work: the record before, and as it left it.
create table run_records (
  space_id uuid not null,
  run_id uuid not null references runs (id) on delete cascade,
  record_id uuid not null,
  model_id uuid not null,
  before jsonb,
  after jsonb not null,
  at timestamptz not null default clock_timestamp(),
  -- A person changed something of the record since: they had it before their eyes.
  seen_at timestamptz,
  primary key (run_id, record_id)
);
create index run_records_record on run_records (record_id, at desc);

-- What people changed in the work of an agent.
create table corrections (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  run_id uuid not null references runs (id) on delete cascade,
  -- The request or the record it was made in.
  request_id uuid references requests (id) on delete cascade,
  record_id uuid,
  -- Empty: a remark, about the whole.
  key text not null default '',
  label text not null default '',
  was jsonb,
  now jsonb,
  said text not null default '' check (length(said) <= 4000),
  actor jsonb not null,
  at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(request_id, record_id) = 1)
);
create unique index corrections_once on corrections (run_id, coalesce(request_id, record_id), key);

-- A change of a skill that an agent proposes.
create table skill_changes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  skill_id uuid not null references skills (id) on delete cascade,
  -- The version it was written for.
  version int not null,
  edits jsonb not null,
  because text not null check (length(because) between 1 and 500),
  -- The matter held something from outside.
  outside boolean not null default false,
  state text not null default 'proposed' check (state in ('proposed', 'kept', 'refused')),
  -- The work that was corrected, and the one that proposes.
  from_run uuid references runs (id) on delete set null,
  run_id uuid references runs (id) on delete set null,
  agent_id uuid references agents (id),
  decided_by jsonb,
  decided_at timestamptz,
  at timestamptz not null default now()
);
create index skill_changes_skill on skill_changes (skill_id, at desc);
create unique index skill_changes_open on skill_changes (skill_id) where state = 'proposed';

-- Called to learn from what was corrected in this work.
alter table runs add column learns uuid references runs (id) on delete cascade;
-- A trial of a change of a skill, on a work of before.
alter table cases add column tries_change uuid references skill_changes (id) on delete cascade,
  add column tries_run uuid references runs (id) on delete cascade;
create index cases_tries_change on cases (tries_change) where tries_change is not null;
alter table tried drop constraint tried_kind_check;
alter table tried add constraint tried_kind_check check (kind in ('change', 'action', 'later', 'were'));

alter table requests drop constraint requests_kind_check;
alter table requests add constraint requests_kind_check
  check (kind in ('action', 'question', 'result', 'change', 'trouble', 'lesson', 'access', 'skill'));

alter table skill_versions enable row level security;
alter table skill_versions force row level security;
create policy skill_versions_space on skill_versions using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table skill_uses enable row level security;
alter table skill_uses force row level security;
create policy skill_uses_space on skill_uses using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table run_records enable row level security;
alter table run_records force row level security;
create policy run_records_space on run_records using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table corrections enable row level security;
alter table corrections force row level security;
create policy corrections_space on corrections using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
alter table skill_changes enable row level security;
alter table skill_changes force row level security;
create policy skill_changes_space on skill_changes using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
