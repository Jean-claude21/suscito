-- What left and what was decided, newest first.
create index actions_past on actions (space_id, ended_at desc, id desc) where state in ('done', 'unsure');
create index requests_past on requests (space_id, answered_at desc, id desc) where state = 'answered';
