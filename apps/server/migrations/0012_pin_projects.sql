-- A project is kept at hand like a team.
alter table pins drop constraint pins_kind_check;
alter table pins add constraint pins_kind_check
  check (kind in ('talk', 'agent', 'person', 'team', 'project', 'board', 'model'));
