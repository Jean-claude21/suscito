-- Said aloud: which of its files is the voice, and how long it lasts. Its words are its text.
alter table messages add column spoken jsonb check (jsonb_typeof(spoken) = 'object');
-- Of a call: what was said and what is left to do, written once it is over.
alter table runs add column summary jsonb check (jsonb_typeof(summary) = 'object');
