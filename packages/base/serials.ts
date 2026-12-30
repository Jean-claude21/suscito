// Numbers given one after the other, that no two records share.
import type { Scoped } from '@kete/core';
import type { StoredField } from './fields.ts';
import type { ModelRow } from './model.ts';
import type { Effect } from './ops.ts';
import type { Values } from './values.ts';
import { isShown } from './form.ts';

const serials = (fields: StoredField[] = []) =>
  fields.flatMap((f) => (!f.archived && f.kind === 'serial' ? [f] : []));

/** Gives a record the numbers it lacks. The counter is held until the change ends: no gap, no twin. */
export async function number(
  tx: Scoped,
  model: string,
  fields: StoredField[],
  values: Values,
  day: string,
): Promise<Values> {
  const next = { ...values };
  for (const f of serials(fields)) {
    // Until it is shown it is not given: a draft takes no number.
    if (next[f.key] !== undefined || !isShown(f, next)) continue;
    const year = f.yearly ? day.slice(0, 4) : '';
    const { rows } = await tx.query<{ last: number }>(
      `insert into serials (space_id, model_id, key, period, last) values (kete_space(), $1, $2, $3, 1)
       on conflict (space_id, model_id, key, period) do update set last = serials.last + 1
       returning last`,
      [model, f.key, year],
    );
    next[f.key] = [f.prefix, year, String(rows[0]!.last).padStart(f.digits, '0')]
      .filter(Boolean)
      .join('-');
  }
  return next;
}

/** What a change that waits would do, without numbers it does not have yet. */
export const unnumbered = (models: Map<string, ModelRow>, effects: Effect[]): Effect[] =>
  effects.map((e) => {
    if (e.on === 'model' || !e.after) return e;
    const keys = serials(models.get(e.model)?.fields)
      .map((f) => f.key)
      .filter((key) => e.before?.values[key] === undefined);
    if (!keys.length) return e;
    const values = Object.fromEntries(
      Object.entries(e.after.values).filter(([key]) => !keys.includes(key)),
    );
    return { ...e, after: { ...e.after, values } };
  });
