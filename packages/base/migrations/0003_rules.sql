-- What must stay true of the records of a model, in the words of whoever wrote it.
alter table models add column rules jsonb not null default '[]' check (jsonb_typeof(rules) = 'array');

-- Who holds each value of a field said unique. The key settles two writings made at once.
create table unique_values (
  space_id uuid not null,
  model_id uuid not null references models (id) on delete cascade,
  key text not null,
  value text not null,
  record_id uuid not null references records (id) on delete cascade,
  primary key (space_id, model_id, key, value)
);
create index unique_values_record on unique_values (record_id);

alter table unique_values enable row level security;
alter table unique_values force row level security;
create policy unique_values_space on unique_values using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- One value however it is typed: case, spaces around and between, the signs of a phone number.
create function kete_same(input text, format text) returns text language sql immutable parallel safe as $$
  select case
    when format = 'phone' then regexp_replace(input, '\D', '', 'g')
    when format = 'number' then trim_scale(input::numeric)::text
    else lower(regexp_replace(btrim(input), '\s+', ' ', 'g'))
  end
$$;
