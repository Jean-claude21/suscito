-- How far a person lets an agent go by itself in one attribution, after having looked at what it did.
create table trusts (
  space_id uuid not null,
  attribution_id uuid primary key references attributions (id) on delete cascade,
  agent_id uuid not null references agents (id),
  state text not null default 'asks' check (state in ('asks', 'offered', 'alone')),
  -- What it no longer asks for.
  opens text[] not null default '{}' check (opens <@ array['result', 'change']),
  -- Works are counted from there.
  since timestamptz not null default now(),
  actor jsonb
);
alter table trusts enable row level security;
alter table trusts force row level security;
create policy trusts_space on trusts using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
create index runs_attribution_agent on runs (attribution_id, agent_id, created_at desc)
  where attribution_id is not null;

alter table requests drop constraint requests_kind_check;
alter table requests add constraint requests_kind_check check (kind in
  ('action', 'question', 'result', 'change', 'trouble', 'lesson', 'access', 'skill', 'trust'));
