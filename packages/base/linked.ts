// The records that lead to one: the quotes of a customer, the orders of an article.
import type { Scoped } from '@kete/core';
import { type Access, reachSql } from './access.ts';
import { linksIn } from './fields.ts';
import { Params } from './query.ts';
import { get, models } from './reading.ts';

export interface Linked {
  model: string;
  /** The field that leads here, and the column when it is one of its lines. */
  key: string;
  column?: string;
  count: number;
  /** The last ones. */
  records: { id: string; title: string }[];
}

/** By model and field, as far as this access sees. Those with none are there too: one may add. */
export async function linked(tx: Scoped, access: Access, id: string): Promise<Linked[]> {
  const entry = await get(tx, access, id);
  const all: Linked[] = [];
  for (const model of await models(tx, access))
    for (const { key, column, model: to } of linksIn(model.fields)) {
      if (to !== entry.model) continue;
      const params = new Params();
      const at = `values -> ${params.add(key)}::text`;
      const leads = column
        ? `${at} @> ${params.add(JSON.stringify([{ [column]: entry.id }]))}::jsonb`
        : `${at} ? ${params.add(entry.id)}::text`;
      const { rows } = await tx.query<{ id: string; title: string; n: number }>(
        `select id, title, (count(*) over ())::int as n from records
         where model_id = ${params.add(model.id)}::uuid and deleted_at is null and ${leads}
           and ${reachSql(access, params)}
         order by created_at desc, id limit 5`,
        params.list,
      );
      all.push({
        model: model.id,
        key,
        ...(column && { column }),
        count: rows[0]?.n ?? 0,
        records: rows.map(({ id, title }) => ({ id, title })),
      });
    }
  return all;
}
