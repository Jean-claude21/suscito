import type { Field } from '@kete/base';
import type { Scoped } from '@kete/core';

/**
 * An agent often prepares a record and forgets to put it in its result: who reads it would have to look for
 * it. What it wrote in this work is known, so the link is filled in when there is no doubt about it.
 */
export async function joined(
  tx: Scoped,
  run: string,
  fields: Field[],
  raw: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const links = fields.filter((f) => f.kind === 'link');
  const left = links.filter(
    (f) =>
      [undefined, null, ''].includes(raw[f.key] as undefined) &&
      !f.show &&
      links.filter((o) => o.model === f.model).length === 1,
  );
  if (!left.length) return raw;
  const { rows } = await tx.query<{ record: string; model: string }>(
    // With what it wrote before someone asked for another version of the same work.
    `select w.record_id as record, w.model_id as model from run_records w
       join runs r on r.id = w.run_id join runs me on me.id = $1
     where r.case_id = me.case_id and r.attribution_id = me.attribution_id
     group by 1, 2 order by min(w.at)`,
    [run],
  );
  const all = { ...raw };
  for (const f of left) {
    const its = rows.filter((r) => r.model === f.model).map((r) => r.record);
    if (f.multiple && its.length) all[f.key] = its;
    else if (its.length === 1) all[f.key] = its[0];
  }
  return all;
}
