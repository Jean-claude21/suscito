-- Put to someone while another is away: whose it is, so that it goes back to them, and is told.
alter table requests add column stands_for text;
create index requests_stands on requests (space_id, stands_for, state) where stands_for is not null;

-- Whoever was away reads what was decided for them.
drop policy requests_space on requests;
create policy requests_space on requests using (kete_system() or (space_id = kete_space()
    and (kete_viewer() is null or person = kete_viewer() or stands_for = kete_viewer()
      or ((case_id is null or exists (select 1 from cases c where c.id = case_id))
        and (kete_reach() is null or (case_id is not null and not exists (
          select 1 from jsonb_array_elements(coalesce(body -> 'effects', '[]')) e
          where e ->> 'on' = 'record' and not kete_reaches(kete_reach(), (e ->> 'model')::uuid,
            coalesce(nullif(e -> 'after', 'null') -> 'values', e -> 'before' -> 'values'), null))))))))
  with check (kete_system() or space_id = kete_space());
