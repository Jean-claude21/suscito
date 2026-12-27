-- A record has one talk, that everyone may read: whoever writes there, or is named, is in it.
alter table cases add column record_id uuid references records (id)
  check (record_id is null or (kind = 'talk' and not private));
create unique index cases_record on cases (record_id) where record_id is not null;
