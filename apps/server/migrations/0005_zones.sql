-- The clock a person lives by, told by their browser.
alter table accounts add column zone text not null default 'Europe/Paris' check (length(zone) between 1 and 60);
