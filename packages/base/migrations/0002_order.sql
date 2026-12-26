-- Made together, they keep the order they were made in.
alter table models alter column created_at set default clock_timestamp();
