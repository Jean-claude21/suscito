-- The teams whose agents have it, beside the agents it is given to one by one.
alter table connections add column teams uuid[] not null default '{}';
-- By agent, how far it goes there: { reads: alone | ask, writes: alone | ask | never }.
alter table connections add column modes jsonb not null default '{}';
