-- What is not for the company, or not to be done: why, who said so, and whether someone went back on it.
alter table cases add column aside jsonb check (aside is null or jsonb_typeof(aside) = 'object');
