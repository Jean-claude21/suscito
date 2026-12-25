-- The scope of a transaction. Every table of every module reads these two functions in its policy.
create function kete_space() returns uuid language sql stable
  as $$ select nullif(current_setting('kete.space', true), '')::uuid $$;

create function kete_system() returns boolean language sql stable
  as $$ select coalesce(current_setting('kete.scope', true), '') = 'system' $$;

-- Text as people compare it: no case, no accents, single spaces.
create function kete_fold(input text) returns text language sql immutable parallel safe as $$
  select trim(regexp_replace(replace(replace(replace(lower(translate(coalesce(input, ''),
    'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿ’‘',
    'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyy''''')),
    'œ', 'oe'), 'æ', 'ae'), 'ß', 'ss'), '\s+', ' ', 'g'))
$$;
