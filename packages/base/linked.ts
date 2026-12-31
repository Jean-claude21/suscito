// The records that lead to one: the quotes of a customer, the orders of an article.
import type { Scoped } from '@kete/core';
import { type Access, reachSql } from './access.ts';
import { linksIn } from './fields.ts';
import { serialOf } from './form.ts';
import { Params } from './query.ts';
import { get, models } from './reading.ts';

export interface Linked {
  model: string;
  /** The field that leads here, and the column when it is one of its lines. */
  key: string;
  column?: string;
  count: number;
  /** The last ones. */
  records: { id: string; title: string; number?: string }[];
}

/** Those that lead to one of these, then those that lead to them, and so on: all that hangs on them. */
export async function hanging(tx: Scoped, ids: string[]): Promise<string[]> {
  const access: Access = { level: 'manage' };
  const { rows } = await tx.query<{ id: string; model: string }>(
    'select id, model_id as model from records where id = any($1::uuid[]) and deleted_at is null',
    [ids],
  );
  const found = new Map(rows.map((r) => [r.id, r.model]));
  const all = await models(tx, access);
  for (let last = rows; last.length;) {
    const next: typeof rows = [];
    for (const model of all)
      for (const { key, column, model: to } of linksIn(model.fields)) {
        const wanted = last.filter((r) => r.model === to).map((r) => r.id);
        if (!wanted.length) continue;
        const { rows: led } = await tx.query<{ id: string }>(
          `select id from records where model_id = $1 and deleted_at is null and ${
            column
              ? `exists (select 1 from jsonb_array_elements(values -> $2::text) l
                   where l ->> $4::text = any($3::text[]))`
              : `values -> $2::text ?| $3::text[]`
          }`,
          [model.id, key, wanted, ...(column ? [column] : [])],
        );
        for (const { id } of led)
          if (!found.has(id)) {
            found.set(id, model.id);
            next.push({ id, model: model.id });
          }
      }
    last = next;
  }
  return [...found.keys()];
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
      const { rows } = await tx.query<{
        id: string;
        title: string;
        number: string | null;
        n: number;
      }>(
        `select id, title, values ->> ${params.add(serialOf(model.fields) ?? '')}::text as number,
                (count(*) over ())::int as n from records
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
        records: rows.map(({ id, title, number }) => ({ id, title, ...(number && { number }) })),
      });
    }
  return all;
}
