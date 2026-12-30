-- What happened, newest first: a change counts from the moment it was accepted.
create index changes_when on changes (space_id, (coalesce(decided_at, at)) desc, id desc)
  where state in ('applied', 'undone');
create index changes_actor on changes (space_id, (actor ->> 'id'), position desc);
