-- How far whoever looks may see, as the application worked it out. Null: everything.
create function kete_reach() returns jsonb language sql stable
  as $$ select nullif(current_setting('kete.reach', true), '')::jsonb $$;
