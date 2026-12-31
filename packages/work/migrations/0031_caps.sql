-- How many times a month agents may be called: all of them, or one.
create table caps (
  space_id uuid not null,
  agent_id uuid references agents (id) on delete cascade,
  works int not null check (works between 0 and 1000000),
  -- Where the month begins.
  zone text not null default 'UTC',
  -- The month whose end was told already.
  told timestamptz,
  unique nulls not distinct (space_id, agent_id)
);
alter table caps enable row level security;
alter table caps force row level security;
create policy caps_space on caps using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
create index passes_space on passes (space_id, ended_at);

create function kete_month(zone text, months int default 0) returns timestamptz language sql stable as
$$ select (date_trunc('month', now() at time zone zone) + make_interval(months => months)) at time zone zone $$;

-- Called or being called this month, by a space, or by one agent of it.
create function kete_called(space uuid, agent uuid, since timestamptz) returns int language sql stable as
$$ select ((select count(*) from passes p where p.space_id = space and p.ended_at >= since
      and p.how <> 'limit' and (agent is null or p.agent_id = agent))
    + (select count(*) from runs r where r.space_id = space and r.state = 'running'
      and r.agent_id is not null and (agent is null or r.agent_id = agent)))::int $$;

-- Whether an agent has to wait for the next month.
create function kete_capped(space uuid, agent uuid) returns boolean language sql stable as
$$ select exists (select 1 from caps c where c.space_id = space
    and (c.agent_id is null or c.agent_id = agent)
    and kete_called(space, c.agent_id, kete_month(c.zone)) >= c.works) $$;
