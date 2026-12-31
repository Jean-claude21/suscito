-- What agents know how to do, written once and given to several.
create table skills (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  name text not null check (length(name) between 1 and 60),
  -- When to use it: with this an agent chooses to open it.
  about text not null default '' check (length(about) <= 1000),
  text text not null default '' check (length(text) <= 50000),
  origin text check (length(origin) between 1 and 500),
  -- Every agent of the space has it.
  everyone boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index skills_name on skills (space_id, kete_fold(name));
alter table skills enable row level security;
alter table skills force row level security;
create policy skills_space on skills using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- Rows are held to their space, even for their owner: this looks at all of them, until its end.
select set_config('kete.scope', 'system', true);
-- Those written inside agents and teams become skills given to them: one for each different text.
create function pg_temp.skill_ids(space uuid, held jsonb) returns jsonb language plpgsql as $$
declare
  one jsonb;
  called text;
  tried text;
  words text;
  known uuid;
  n int;
  ids jsonb := '[]';
begin
  for one in select e from jsonb_array_elements(coalesce(held, '[]')) with ordinality x(e, i) order by i loop
    called := left(btrim(one ->> 'name'), 60);
    words := coalesce(one ->> 'text', '');
    n := 1;
    loop
      tried := case n when 1 then called else btrim(left(called, 56)) || ' ' || n end;
      select id into known from skills where space_id = space and kete_fold(name) = kete_fold(tried)
        and text = words;
      exit when known is not null;
      if not exists (select 1 from skills where space_id = space and kete_fold(name) = kete_fold(tried)) then
        insert into skills (space_id, name, text) values (space, tried, words) returning id into known;
        exit;
      end if;
      n := n + 1;
    end loop;
    if not ids ? known::text then ids := ids || to_jsonb(known::text); end if;
  end loop;
  return ids;
end $$;
update agents set definition = jsonb_set(definition, '{skills}',
    case when deleted_at is null then pg_temp.skill_ids(space_id, definition -> 'skills') else '[]' end)
  where jsonb_array_length(coalesce(definition -> 'skills', '[]')) > 0;
update teams set definition = jsonb_set(definition, '{skills}', pg_temp.skill_ids(space_id, definition -> 'skills'))
  where jsonb_array_length(coalesce(definition -> 'skills', '[]')) > 0;
