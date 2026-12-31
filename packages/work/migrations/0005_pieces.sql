-- What an agent puts in a conversation to be looked at, and what a person had done instead of an action.
alter table messages add column piece jsonb;
alter table actions add column way text check (length(way) between 1 and 40);
