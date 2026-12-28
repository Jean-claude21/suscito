-- Whose a record is: whoever made it, or whom it was made for.
alter table records add column made_by text;
update records r set made_by = c.id from (
  select distinct on (e ->> 'id') e ->> 'id' as record, actor ->> 'id' as id
  from changes, jsonb_array_elements(effects) e
  where state in ('applied', 'undone') and e ->> 'on' = 'record' and e -> 'before' = 'null'::jsonb
  order by e ->> 'id', position) c
where c.record = r.id::text;

-- The one place that says whether a record is within reach: all of its model, none, or only one's own,
-- made by them or naming them. `reach`: {"me", "rest", "models": {id: "all" | "own" | "none"}}.
create function kete_reaches(reach jsonb, model uuid, held jsonb, made text) returns boolean
  language sql immutable parallel safe as $$
  select reach is null or case coalesce(reach -> 'models' ->> model::text, reach ->> 'rest', 'all')
    when 'all' then true
    when 'own' then coalesce(made = reach ->> 'me', false)
      or jsonb_path_exists(held, '$.*[*] ? (@ == $me)', jsonb_build_object('me', reach -> 'me'))
    else false end
$$;
