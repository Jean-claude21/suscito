-- Made together, they keep the order they were made in.
alter table agents alter column created_at set default clock_timestamp();
alter table attributions alter column created_at set default clock_timestamp();
alter table teams alter column created_at set default clock_timestamp();
