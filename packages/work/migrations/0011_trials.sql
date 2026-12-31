-- A trial is a matter of its own kind: the agents work for real, and nothing leaves nor stays.
alter table cases drop constraint cases_kind_check;
alter table cases add constraint cases_kind_check check (kind in ('case', 'talk', 'trial'));
-- The attribution it tries.
alter table cases add column tries uuid references attributions (id);
alter table cases add constraint cases_tries check ((kind = 'trial') = (tries is not null));
create index cases_trials on cases (tries, created_at desc) where tries is not null;

-- What would have been written, sent or waited for.
create table tried (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  case_id uuid not null references cases (id),
  run_id uuid not null references runs (id),
  position bigint generated always as identity,
  kind text not null check (kind in ('change', 'action', 'later')),
  -- A person would have decided of it.
  asks boolean not null default false,
  body jsonb not null,
  at timestamptz not null default clock_timestamp()
);
create index tried_case on tried (case_id, position);
alter table tried enable row level security;
alter table tried force row level security;
create policy tried_space on tried using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
