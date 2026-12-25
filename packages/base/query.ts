import { KeteError } from '@kete/core';
import { z } from 'zod';
import type { Field } from './fields.ts';

export const Condition = z.object({
  field: z.string().max(40),
  is: z.enum(['equal', 'not', 'contains', 'over', 'under', 'any', 'empty', 'filled']),
  value: z
    .union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(500)).max(100)])
    .optional(),
});
export type Condition = z.infer<typeof Condition>;

export const Query = z.object({
  model: z.uuid(),
  /** All of them hold. */
  where: z.array(Condition).max(20).default([]),
  /** A field, or when the record was made. */
  order: z.object({ by: z.string().max(40), down: z.boolean().default(false) }).optional(),
  /** Where the previous page stopped. */
  after: z.string().max(2000).optional(),
  limit: z.number().int().min(1).max(200).default(50),
});
export type Query = z.input<typeof Query>;

/** The parameters of a statement being written: a value never enters the text of the SQL. */
export class Params {
  readonly list: unknown[] = [];
  add(value: unknown): string {
    this.list.push(value);
    return `$${this.list.length}`;
  }
}

export const CREATED = 'created';

/** How the database reads a field, in a form it can compare and sort. */
export function expression(field: Field, params: Params): string {
  const key = `${params.add(field.key)}::text`;
  switch (field.kind) {
    case 'number':
      return `(values ->> ${key})::numeric`;
    case 'money':
      return `(values -> ${key} ->> 'amount')::numeric`;
    case 'checkbox':
      return `coalesce((values ->> ${key})::boolean, false)`;
    default:
      return `(values ->> ${key})`;
  }
}

/** One condition as SQL. An unknown field, an operator without meaning: refused, never ignored. */
export function conditionSql(fields: Field[], c: Condition, params: Params): string {
  const field = fields.find((f) => f.key === c.field);
  if (!field) throw new KeteError('unknown_field', 400, { key: c.field });
  const wrong = () => new KeteError('bad_condition', 400, { key: c.field, is: c.is });
  const present = () => `values ? ${params.add(field.key)}::text`;
  if (c.is === 'empty') return `not (${present()})`;
  if (c.is === 'filled') return present();
  const list = 'multiple' in field && field.multiple;
  const v = c.value;
  if (v === undefined) throw wrong();

  if (list) {
    const key = params.add(field.key);
    if (c.is === 'contains' && typeof v === 'string')
      return `coalesce(values -> ${key}::text, '[]') ? ${params.add(v)}::text`;
    if (c.is === 'any' && Array.isArray(v))
      return `coalesce(values -> ${key}::text, '[]') ?| ${params.add(v)}::text[]`;
    throw wrong();
  }
  const sql = expression(field, params);
  if (c.is === 'any') {
    if (!Array.isArray(v) || ['number', 'money', 'checkbox'].includes(field.kind)) throw wrong();
    return `${sql} = any(${params.add(v)}::text[])`;
  }
  if (c.is === 'contains') {
    if (field.kind !== 'text' || typeof v !== 'string') throw wrong();
    return `position(kete_fold(${params.add(v)}) in kete_fold(${sql})) > 0`;
  }
  let right: string;
  if (field.kind === 'number' || field.kind === 'money') {
    const n = typeof v === 'number' ? v : Number.NaN;
    if (!Number.isFinite(n)) throw wrong();
    right = `${params.add(n)}::numeric`;
  } else if (field.kind === 'checkbox') {
    if (typeof v !== 'boolean') throw wrong();
    right = `${params.add(v)}::boolean`;
  } else {
    if (typeof v !== 'string') throw wrong();
    right = `${params.add(v)}::text`;
  }
  switch (c.is) {
    case 'equal':
      return field.kind === 'text'
        ? `kete_fold(${sql}) = kete_fold(${right})`
        : `${sql} = ${right}`;
    case 'not':
      return `${sql} is distinct from ${right}`;
    default:
      if (field.kind === 'checkbox' || field.kind === 'choice' || field.kind === 'link')
        throw wrong();
      return `${sql} ${c.is === 'over' ? '>' : '<'} ${right}`;
  }
}

/** The order and the start of a page. Empty values come last, whichever the direction. */
export function pageSql(
  fields: Field[],
  order: { by: string; down: boolean } | undefined,
  after: string | undefined,
  params: Params,
): { sort: string; start: string; order: string } {
  const by = order?.by ?? CREATED;
  const down = order?.down ?? true;
  let sort = 'created_at';
  let cast = 'timestamptz';
  if (by !== CREATED) {
    const field = fields.find((f) => f.key === by);
    if (!field) throw new KeteError('unknown_field', 400, { key: by });
    if (('multiple' in field && field.multiple) || (field.kind === 'text' && field.long))
      throw new KeteError('bad_order', 400, { key: by });
    sort = expression(field, params);
    cast =
      { number: 'numeric', money: 'numeric', checkbox: 'boolean' }[field.kind as string] ?? 'text';
    if (field.kind === 'text') sort = `kete_fold(${sort})`;
  }
  let start = 'true';
  if (after) {
    const [value, id] = readCursor(after);
    const last = `${params.add(id)}::uuid`;
    if (value === null) start = `(${sort} is null and id > ${last})`;
    else {
      const v = `${params.add(value)}::${cast}`;
      start = `(${sort} ${down ? '<' : '>'} ${v} or ${sort} is null or (${sort} = ${v} and id > ${last}))`;
    }
  }
  return { sort, start, order: `${sort} ${down ? 'desc' : 'asc'} nulls last, id` };
}

export const writeCursor = (value: string | null, id: string) =>
  Buffer.from(JSON.stringify([value, id])).toString('base64url');

function readCursor(text: string): [string | null, string] {
  try {
    return z
      .tuple([z.string().max(1500).nullable(), z.uuid()])
      .parse(JSON.parse(Buffer.from(text, 'base64url').toString()));
  } catch {
    throw new KeteError('bad_cursor');
  }
}
