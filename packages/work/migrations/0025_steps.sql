-- A step may wait, and may be done by nobody: when it is due, what it started from, what it made.
alter table runs drop constraint runs_state_check;
alter table runs add constraint runs_state_check check
  (state in ('ready', 'running', 'done', 'asked', 'failed', 'dropped', 'skipped', 'waiting'));
alter table runs
  add column waited_for timestamptz,
  add column source uuid,
  add column made uuid[] not null default '{}',
  add constraint runs_waiting check (state <> 'waiting' or not_before is not null);
create index runs_waiting on runs (not_before) where state = 'waiting';
-- What was made for a record, so that it is not made twice.
create index runs_source on runs (attribution_id, source) where source is not null;
-- The steps nobody holds that led to it, one after the other, without anyone in between.
alter table cases add column chain uuid[] not null default '{}';
-- What goes on about one record.
create index facts_record on facts (space_id, (values ->> 'record')) where values ? 'record';
