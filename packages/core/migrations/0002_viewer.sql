-- Who looks, when a person does: a module may keep rows for some people only. Null for the application.
create function kete_viewer() returns text language sql stable
  as $$ select nullif(current_setting('kete.viewer', true), '') $$;
