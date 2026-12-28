-- Whom an agent works for in a talk: it never shows more than they may see. And the talk it was asked
-- in, when its answer went to them alone.
alter table runs
  add column asker text,
  add column aside_of uuid references cases (id) on delete set null;
-- Left where the question was asked: to whom the answer went, and where.
alter table messages add column aside jsonb check (jsonb_typeof(aside) = 'object');

-- What a team says is for the team: it may see what the others do not.
update cases set private = true where team_id is not null;

-- A record out of reach takes its talk with it, and who has no access to the cases finds none.
drop policy cases_space on cases;
create policy cases_space on cases using (kete_system() or (space_id = kete_space()
    and (not private or kete_viewer() is null
      or exists (select 1 from talk_members m where m.case_id = cases.id and m.id = kete_viewer()))
    and (kete_reach() is null or (
      (kind = 'talk' or coalesce(kete_reach() ->> 'cases', '') <> 'none')
      and (record_id is null or exists (select 1 from records r where r.id = record_id
        and kete_reaches(kete_reach(), r.model_id, r.values, r.made_by)))))))
  with check (kete_system() or space_id = kete_space());

-- A change shows what it writes: whoever it is not put to sees it only when they see its records.
drop policy requests_space on requests;
create policy requests_space on requests using (kete_system() or (space_id = kete_space()
    and (kete_viewer() is null or person = kete_viewer()
      or ((case_id is null or exists (select 1 from cases c where c.id = case_id))
        and (kete_reach() is null or (case_id is not null and not exists (
          select 1 from jsonb_array_elements(coalesce(body -> 'effects', '[]')) e
          where e ->> 'on' = 'record' and not kete_reaches(kete_reach(), (e ->> 'model')::uuid,
            coalesce(nullif(e -> 'after', 'null') -> 'values', e -> 'before' -> 'values'), null))))))))
  with check (kete_system() or space_id = kete_space());

-- Someone asks to see what is closed to them.
alter table requests drop constraint requests_kind_check;
alter table requests add constraint requests_kind_check
  check (kind in ('action', 'question', 'result', 'change', 'trouble', 'lesson', 'access'));
