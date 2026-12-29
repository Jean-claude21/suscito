-- What one had under one's eyes when one wrote: addresses, never a copy of what is there.
alter table messages add column pointed jsonb check (jsonb_typeof(pointed) = 'object');
alter table messages drop constraint messages_gone;
alter table messages add constraint messages_gone check (gone_at is null or (text = '' and piece is null
  and vote is null and pinned is null and records = '{}' and pointed is null));
