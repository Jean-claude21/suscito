-- What is ready to be asked about the tables of an application.
alter table apps add column tasks jsonb not null default '[]' check (jsonb_typeof(tasks) = 'array');
