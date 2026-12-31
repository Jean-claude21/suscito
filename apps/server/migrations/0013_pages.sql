-- An application is made of pages. What it brought stays in `made`; what it shows is here.
alter table apps
  add column icon text not null default 'box' check (icon ~ '^[a-z]{1,30}$'),
  -- The agent one asks about it.
  add column holder uuid references agents (id) on delete set null,
  add column pages jsonb not null default '[]' check (jsonb_typeof(pages) = 'array'),
  -- Pages taken off, that one gesture brings back.
  add column cut jsonb not null default '[]' check (jsonb_typeof(cut) = 'array'),
  -- Taken away, and that may come back: its pages wait with it.
  add column gone_at timestamptz;

-- An application, and one of its pages, are kept at hand like the rest.
alter table pins drop constraint pins_kind_check;
alter table pins add constraint pins_kind_check
  check (kind in ('talk', 'agent', 'person', 'team', 'project', 'board', 'model', 'app', 'page'));

-- What companies have already becomes pages: a board and a model each. Nothing is moved nor copied.
-- On a new database, views and boards are not there yet, and there is nothing to move.
do $$
begin
  if to_regclass('views') is null or to_regclass('boards') is null then return; end if;
  execute $move$
    create temporary table page_of on commit drop as
      select b.space_id, 'board' as kind, b.id, 0 as part, b.position,
        jsonb_build_object('name', b.name, 'board', b.id, 'views', '[]'::jsonb) as shown
      from boards b
      union all
      select m.space_id, 'model', m.id, 1, extract(epoch from m.created_at),
        jsonb_build_object('aim', 'list', 'name', m.name, 'model', m.id, 'views', coalesce((
          select jsonb_agg(v.id order by v.position, v.id)
          from (select * from views v where v.model_id = m.id order by v.position, v.id limit 40) v
        ), '[]'::jsonb))
      from models m where m.deleted_at is null;

    -- Each application, with what it brought. The first board is what one arrives on.
    update apps a set pages = p.pages from (
      select id, jsonb_agg(
          shown || jsonb_build_object('id', gen_random_uuid(), 'out', false)
          || case when kind = 'model' then '{}'::jsonb
               when n = 1 then '{"aim": "home"}'::jsonb else '{"aim": "results"}'::jsonb end
          order by n) as pages
      from (
        select a.id, p.kind, p.shown, row_number() over (partition by a.id order by p.part, m.at) as n
        from apps a
        cross join lateral jsonb_array_elements(a.made) with ordinality m (one, at)
        join page_of p on p.space_id = a.space_id and p.kind = m.one ->> 'kind'
          and p.id::text = m.one ->> 'id'
      ) x group by id
    ) p where p.id = a.id;

    -- What belonged to none: one application, that brought nothing. Taking it away leaves everything.
    insert into apps (space_id, name, about, icon, made, installed_by, pages)
    select x.space_id,
      case when w.locale = 'en' then 'Our data' else 'Nos données' end,
      case when w.locale = 'en' then 'Your tables and your dashboards'
        else 'Vos tables et vos tableaux de bord' end,
      'table', '[]', w.id::text,
      jsonb_agg(
        x.shown || jsonb_build_object('id', gen_random_uuid(), 'out', false)
        || case when x.kind = 'model' then '{}'::jsonb
             when x.n = 1 then '{"aim": "home"}'::jsonb else '{"aim": "results"}'::jsonb end
        order by x.n)
    from (
      select p.*, row_number() over (partition by p.space_id order by p.part, p.position, p.id) as n
      from page_of p
      where not exists (
        select 1 from apps a, jsonb_array_elements(a.made) m
        where a.space_id = p.space_id and m ->> 'kind' = p.kind and m ->> 'id' = p.id::text)
    ) x
    join lateral (
      select a.id, a.locale from members m join accounts a on a.id = m.account_id
      where m.company_id = x.space_id order by m.role = 'admin' desc, m.joined_at limit 1
    ) w on true
    group by x.space_id, w.id, w.locale;
  $move$;
end $$;
