-- A team depends on another; what one answers for belongs to a team, and to a role in it.
alter table teams add column parent_id uuid references teams (id) check (parent_id <> id);
create index teams_parent on teams (parent_id) where parent_id is not null;

alter table attributions
  add column team_id uuid references teams (id) on delete set null,
  -- The key of a role written in the definition of this team.
  add column role_id uuid;
create index attributions_team on attributions (team_id) where team_id is not null;

-- Those that exist join the team of whoever holds them, when there is only one.
update attributions a set team_id = one.team
from (
  select a2.id, (array_agg(t.id))[1] as team
  from attributions a2
  join attribution_versions v on v.attribution_id = a2.id and v.version = a2.version
  join teams t on t.space_id = a2.space_id
    and t.definition -> 'members' @> jsonb_build_array(jsonb_build_object('id', v.definition #>> '{holder,id}'))
  group by a2.id having count(*) = 1
) one where one.id = a.id;
