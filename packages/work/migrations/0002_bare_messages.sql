-- A message may be made of files alone: the application attaches them.
alter table messages drop constraint messages_text_check;
alter table messages add constraint messages_text_check check (length(text) <= 40000);
