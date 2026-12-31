-- A proposal may bring a skill that is not written yet: it has its name, and is made once accepted.
alter table skill_changes alter column skill_id drop not null;
alter table skill_changes add column name text check (length(name) between 1 and 60),
  add column about text not null default '' check (length(about) <= 1000),
  add constraint skill_changes_of check (skill_id is not null or name is not null);
-- One at a time for each agent.
create unique index skill_changes_first on skill_changes (agent_id)
  where state = 'proposed' and skill_id is null;
