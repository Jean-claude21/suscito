-- The next hour of an attribution that starts at a time.
create table alarms (
  attribution_id uuid primary key references attributions (id) on delete cascade,
  space_id uuid not null,
  at timestamptz not null
);
create index alarms_at on alarms (at);
alter table alarms enable row level security;
alter table alarms force row level security;
create policy alarms_space on alarms using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- What a case was opened for, when it is not a message: the same thing again finds it.
alter table cases add column about text check (length(about) <= 200);
create unique index cases_about on cases (space_id, about) where about is not null and state = 'open';

-- An agent chose to come back: why, and how often already.
alter table runs
  add column back text check (length(back) between 1 and 1000),
  add column backs int not null default 0;
create index runs_later on runs (not_before) where state = 'ready' and not_before is not null;
