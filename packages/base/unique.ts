// Values that only one record may have.
import { KeteError, type Scoped } from '@kete/core';
import type { StoredField } from './fields.ts';
import type { ModelRow } from './model.ts';
import type { Effect } from './ops.ts';
import type { Breaches } from './rules.ts';

const uniques = (fields: StoredField[] = []) =>
  fields.filter((f) => !f.archived && 'unique' in f && f.unique);
/** How two ways of writing one value are told to be the same. */
const formOf = (f: StoredField) =>
  f.kind === 'number' ? 'number' : f.kind === 'text' && f.format === 'phone' ? 'phone' : 'text';

/** The records of a model that have a value there, in the form it is compared in. */
const VALUES = `select id, title, created_at, kete_same(values ->> $2, $3) as value from records
  where model_id = $1 and deleted_at is null and values ? $2`;

/** Gives each record written the values it holds; refuses when another one has them already. */
export async function holdUnique(
  tx: Scoped,
  models: Map<string, ModelRow>,
  effects: Effect[],
): Promise<void> {
  const records = new Map<string, Set<string>>();
  for (const e of effects) {
    if (e.on === 'record') {
      records.set(e.model, (records.get(e.model) ?? new Set()).add(e.id));
      continue;
    }
    const before = uniques(e.before?.fields).map((f) => f.key);
    const after = uniques(e.after?.fields);
    const gone = before.filter((key) => !after.some((f) => f.key === key));
    if (gone.length)
      await tx.query('delete from unique_values where model_id = $1 and key = any($2)', [
        e.id,
        gone,
      ]);
    for (const f of after) if (!before.includes(f.key)) await hold(tx, e.id, f, null);
  }
  for (const [model, ids] of records) {
    const fields = uniques(models.get(model)?.fields);
    if (!fields.length) continue;
    await tx.query('delete from unique_values where record_id = any($1::uuid[])', [[...ids]]);
    for (const f of fields) await hold(tx, model, f, [...ids]);
  }
}

async function hold(tx: Scoped, model: string, field: StoredField, only: string[] | null) {
  const given = [model, field.key, formOf(field), only];
  const mine = `(${VALUES} and ($4::uuid[] is null or id = any($4::uuid[])))`;
  await tx.query(
    `insert into unique_values (space_id, model_id, key, value, record_id)
     select kete_space(), $1, $2, value, id from ${mine} v where value <> '' order by value, created_at
     on conflict do nothing`,
    given,
  );
  const { rows } = await tx.query<{ id: string; title: string }>(
    `select h.id, h.title from ${mine} v
       join unique_values u on u.model_id = $1 and u.key = $2 and u.value = v.value
       join records h on h.id = u.record_id
     where u.record_id <> v.id limit 3`,
    given,
  );
  if (rows.length)
    throw new KeteError('not_unique', 409, { key: field.key, field: field.label, records: rows });
}

/** How many real records share a value of a field, and some of them. */
export async function doubles(tx: Scoped, model: string, field: StoredField): Promise<Breaches> {
  const { rows } = await tx.query<{ id: string; title: string; n: number }>(
    `select id, title, (count(*) over ())::int as n from (
       select *, count(*) over (partition by value) as same from (${VALUES}) v where value <> ''
     ) w where same > 1 order by value, title, id limit 3`,
    [model, field.key, formOf(field)],
  );
  return { count: rows[0]?.n ?? 0, records: rows.map(({ id, title }) => ({ id, title })) };
}
