// A change of a skill that an agent proposes: what it rests on, as whoever reads it may see it.
import { type Access, hiddenKeys, sees } from '@kete/base';
import type { Scoped } from '@kete/core';
import type { ChangeTried, Correction, SkillChange, Work } from '@kete/work';

type Known = Pick<Work, 'skill' | 'skillChange' | 'afterChange' | 'changeTried'>;

export interface ReadChange extends SkillChange {
  /** Of the skill as it is today. */
  name: string;
  about: string;
  now: number;
  everyone: boolean;
  text: string;
  /** With this change. Null: the skill moved, and the passage is no longer there. */
  after: string | null;
  corrections: Correction[];
  /** Corrections that rest on what this reader may not see. */
  closed: number;
  tried: (Omit<ChangeTried, 'title'> & { title: string | null })[];
}

/** Of these records, those this reader reaches. One that is gone is only for who sees all of them. */
async function reached(tx: Scoped, ids: (string | null)[]): Promise<Set<string>> {
  const { rows } = await tx.query<{ id: string }>(
    `select x.id from unnest($1::uuid[]) x (id) where kete_reach() is null or exists (
       select 1 from records r where r.id = x.id
         and kete_reaches(kete_reach(), r.model_id, r.values, r.made_by))`,
    [ids.filter(Boolean)],
  );
  return new Set(rows.map((r) => r.id));
}
/** A row is there only for who may see it: the database holds to it. */
async function open(tx: Scoped, table: 'cases' | 'requests', ids: (string | null)[]) {
  const { rows } = await tx.query<{ id: string }>(
    `select id from ${table} where id = any($1::uuid[])`,
    [ids.filter(Boolean)],
  );
  return new Set(rows.map((r) => r.id));
}

/** Called with the limits of the reader on the transaction. */
export async function readChange(
  tx: Scoped,
  access: Access,
  work: Known,
  id: string,
): Promise<ReadChange> {
  const change = await work.skillChange(tx, id);
  // A first one is not written yet: it is all in the proposal.
  const proposed = change.edits[0]?.with ?? '';
  const skill = change.skill
    ? await work.skill(tx, change.skill)
    : { ...change.first!, version: 0, everyone: false, text: proposed };
  let after: string | null = null;
  try {
    after = change.first ? proposed : work.afterChange(skill, change);
  } catch {
    // Told as such on the screen: they decide on the text of today.
  }
  const { rows: corrected } = await tx.query<Correction & { case: string }>(
    `select c.id, c.run_id as run, c.request_id as request, c.record_id as record, w.model_id as model,
       c.key, c.label, c.was, c.now, c.said, c.actor, c.at, r.case_id as "case"
     from corrections c join runs r on r.id = c.run_id
     left join run_records w on w.run_id = c.run_id and w.record_id = c.record_id
     where c.run_id = $1 order by c.at`,
    [change.work],
  );
  const tried = await work.changeTried(tx, id);
  const records = await reached(tx, [
    ...corrected.map((c) => c.record),
    ...tried.flatMap((x) => x.compared.map((c) => c.record)),
  ]);
  const asked = corrected.map((c) => c.request);
  const requests = await open(tx, 'requests', asked);
  const matters = [...corrected, ...tried].map((x) => x.case);
  const cases = await open(tx, 'cases', matters);
  const may = (of: { model: string | null; record: string | null; key: string }) =>
    !of.record ||
    (records.has(of.record) &&
      !!of.model &&
      sees(access, of.model) &&
      !hiddenKeys(access, of.model).includes(of.key));
  const corrections = corrected.filter(
    (c) => cases.has(c.case) && (!c.request || requests.has(c.request)) && may(c),
  );
  return {
    ...change,
    name: skill.name,
    about: skill.about,
    now: skill.version,
    everyone: skill.everyone,
    text: skill.text,
    after,
    corrections: corrections.map(({ case: _, ...c }) => c),
    closed: corrected.length - corrections.length,
    tried: tried.map((x) => {
      const seen = cases.has(x.case);
      return {
        ...x,
        title: seen ? x.title : null,
        compared: x.compared.filter((c) => seen && may(c)),
      };
    }),
  };
}
