-- A project has its talk, as a team has. A channel is a talk of its own under one of them: `private`
-- when only those chosen are in it, `news` when the whole company reads it and a few write.
alter table cases
  add column project_id uuid references projects (id),
  add column channel text check (channel in ('talk', 'news', 'private')),
  add column purpose text not null default '' check (length(purpose) <= 200),
  add column of_team uuid references teams (id),
  add column of_project uuid references projects (id),
  add constraint cases_place check (of_team is null or of_project is null),
  add constraint cases_placed check (
    (channel is null and of_team is null and of_project is null)
    or (channel is not null and kind = 'talk' and title <> ''));
create unique index cases_project on cases (project_id) where project_id is not null;
-- A private one is told to no one, not even by a name that would be taken.
create unique index cases_channel on cases
  (space_id, coalesce(of_team, of_project, space_id), kete_fold(title)) where channel in ('talk', 'news');

alter table talk_members
  -- There because they are of the team, of the project or of the company: they go when they leave it.
  add column home boolean not null default false,
  -- In `news`, whoever may publish.
  add column posts boolean not null default true;
update talk_members t set home = true from cases c where c.id = t.case_id and c.team_id is not null;

alter table messages
  -- The message it answers: they are read together, beside the talk.
  add column thread uuid references messages (id) on delete cascade check (thread <> id),
  add column pinned jsonb check (jsonb_typeof(pinned) = 'object'),
  add column vote jsonb check (jsonb_typeof(vote) = 'object');
create index messages_thread on messages (thread, position) where thread is not null;
create index messages_pinned on messages (case_id) where pinned is not null;
alter table runs add column thread uuid references messages (id) on delete set null;

-- A sign put on a message, or an opinion given in a vote.
create table marks (
  message_id uuid not null references messages (id) on delete cascade,
  space_id uuid not null,
  kind text not null check (kind in ('agent', 'person')),
  id text not null check (length(id) between 1 and 80),
  voted boolean not null default false,
  value text not null check (length(value) between 1 and 20),
  position bigint generated always as identity,
  primary key (message_id, id, voted, value)
);
create unique index marks_one_voice on marks (message_id, id) where voted;

-- The people told of what moves in a thread, and how far they read it.
create table followed (
  thread uuid not null references messages (id) on delete cascade,
  space_id uuid not null,
  who text not null check (length(who) between 1 and 80),
  seen bigint not null default 0,
  primary key (thread, who)
);
create index followed_who on followed (space_id, who);

alter table marks enable row level security;
alter table marks force row level security;
create policy marks_space on marks using (kete_system() or (space_id = kete_space()
    and (kete_viewer() is null or exists (select 1 from messages m where m.id = marks.message_id))))
  with check (kete_system() or space_id = kete_space());
alter table followed enable row level security;
alter table followed force row level security;
create policy followed_space on followed using (kete_system() or (space_id = kete_space()
    and (kete_viewer() is null or exists (select 1 from messages m where m.id = followed.thread))))
  with check (kete_system() or space_id = kete_space());
