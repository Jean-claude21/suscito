-- Which programs think on a machine, in the order it tries them: said by the machine, shown to its person.
alter table machines add column agents text[] not null default '{}';
