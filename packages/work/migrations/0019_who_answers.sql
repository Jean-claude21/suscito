-- Which agent answers when nobody is named: `none`, one of them, or left to the application.
alter table cases add column lead text check (length(lead) between 1 and 80);
-- Whoever had asked that agents come only when named keeps that.
update cases c set lead = 'none' where kind = 'talk' and agent_id is null
  and exists (select 1 from talk_members m where m.case_id = c.id and m.kind = 'agent')
  and not exists (select 1 from talk_members m where m.case_id = c.id and m.kind = 'agent' and m.follows = 'all');
alter table talk_members drop column follows;

-- To whom a message goes that names no one, while it is looked for and once it is known.
alter table messages add column route jsonb check (jsonb_typeof(route) = 'object');
create index messages_routed on messages (space_id, at) where route is not null;
create index messages_reading on messages (id) where route ->> 'state' = 'reading';
-- What made this agent the one to answer.
alter table runs add column because jsonb check (jsonb_typeof(because) = 'object');
