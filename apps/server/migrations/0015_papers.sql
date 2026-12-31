-- The documents a company makes from its records: the head they share, and what those of each table hold.
create table letterheads (
  space_id uuid primary key references companies (id) on delete cascade,
  head jsonb not null check (jsonb_typeof(head) = 'object')
);
alter table letterheads enable row level security;
alter table letterheads force row level security;
create policy letterheads_space on letterheads using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- The tables come after, on a new database: a model that is gone leaves a line that nobody reads.
create table papers (
  space_id uuid not null references companies (id) on delete cascade,
  model_id uuid not null,
  paper jsonb not null check (jsonb_typeof(paper) = 'object'),
  primary key (space_id, model_id)
);
alter table papers enable row level security;
alter table papers force row level security;
create policy papers_space on papers using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- What left, as it was: its file is kept, and the fields and the record it shows. Whoever may not see
-- one of them may not open it.
create table sent_papers (
  id uuid primary key,
  space_id uuid not null references companies (id) on delete cascade,
  record_id uuid not null,
  file_id uuid,
  name text not null,
  recipient text not null,
  subject text not null,
  shows text[] not null,
  -- The record of whom it is for, when it says something of it.
  for_id uuid,
  sent_by uuid references accounts (id) on delete set null,
  at timestamptz not null default now(),
  state text not null default 'doing' check (state in ('doing', 'done', 'failed', 'unsure'))
);
create index sent_papers_record on sent_papers (space_id, record_id, at desc);
create index sent_papers_by on sent_papers (space_id, sent_by, at desc);
alter table sent_papers enable row level security;
alter table sent_papers force row level security;
create policy sent_papers_space on sent_papers using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());

-- Work done in a company may know its name.
create policy companies_space on companies for select using (id = kete_space());
