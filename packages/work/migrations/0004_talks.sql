-- A talk gathers people and agents. A private one exists only for those who are in it.
alter table cases drop constraint cases_title_check;
alter table cases add constraint cases_title_check
  check (length(title) <= 200 and (kind = 'talk' or title <> ''));
alter table cases drop constraint cases_check;
alter table cases add constraint cases_check check (kind = 'talk' or agent_id is null);
alter table cases
  add column private boolean not null default false check (kind = 'talk' or not private),
  add column team_id uuid references teams (id),
  -- Two people have one talk that lasts: both of them, in order.
  add column pair text;
create unique index cases_team on cases (team_id) where team_id is not null;
create unique index cases_pair on cases (space_id, pair) where pair is not null;

create table talk_members (
  case_id uuid not null references cases (id) on delete cascade,
  space_id uuid not null,
  kind text not null check (kind in ('agent', 'person')),
  id text not null check (length(id) between 1 and 80),
  -- An agent is told of every message, or only of those that name it.
  follows text not null default 'all' check (follows in ('all', 'named')),
  -- The last message it read.
  seen bigint not null default 0,
  position bigint generated always as identity,
  primary key (case_id, id)
);
create index talk_members_who on talk_members (space_id, id);

-- Those that exist were read by everyone: they stay so.
insert into talk_members (case_id, space_id, kind, id, seen)
  select c.id, c.space_id, who.kind, who.id,
    coalesce((select max(m.position) from messages m where m.case_id = c.id), 0)
  from cases c, lateral (values ('person', c.created_by ->> 'id'), ('agent', c.agent_id::text)) who(kind, id)
  where c.kind = 'talk' and (who.kind = 'agent' or c.created_by ->> 'kind' = 'person');

-- Whether the agent has to answer, or may stay silent.
alter table runs add column must boolean not null default true;
drop index runs_ready;
create index runs_ready on runs (owner, must desc, position) where state = 'ready';

alter table talk_members enable row level security;
alter table talk_members force row level security;
create policy talk_members_space on talk_members using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

drop policy cases_space on cases;
create policy cases_space on cases using (kete_system() or (space_id = kete_space()
    and (not private or kete_viewer() is null
      or exists (select 1 from talk_members m where m.case_id = cases.id and m.id = kete_viewer()))))
  with check (kete_system() or space_id = kete_space());

-- What belongs to a talk one is not in does not exist either.
do $$
declare t text;
begin
  foreach t in array array['runs', 'facts', 'actions', 'messages'] loop
    execute format('drop policy %I on %I', t || '_space', t);
    execute format('create policy %I on %I using (kete_system() or (space_id = kete_space()
        and (kete_viewer() is null or exists (select 1 from cases c where c.id = case_id))))
      with check (kete_system() or space_id = kete_space())', t || '_space', t);
  end loop;
end $$;
-- Except what is asked of someone by name.
drop policy requests_space on requests;
create policy requests_space on requests using (kete_system() or (space_id = kete_space()
    and (kete_viewer() is null or case_id is null or person = kete_viewer()
      or exists (select 1 from cases c where c.id = case_id))))
  with check (kete_system() or space_id = kete_space());
