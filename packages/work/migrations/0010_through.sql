-- The program that wrote a message in the name of a person: an assistant of theirs.
alter table messages add column through text check (length(through) between 1 and 60);
