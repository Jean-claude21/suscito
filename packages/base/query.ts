import { KeteError } from '@kete/core';
import { z } from 'zod';
import { dayRange } from './days.ts';
import type { Field } from './fields.ts';

export const Condition = z.object({
  field: z.string().max(40),
  /** `from` and `until` take their bound in, `over` and `under` leave it out. */
  is: z.enum([
    'equal',
    'not',
    'contains',
    'over',
    'under',
    'from',
    'until',
    'any',
    'empty',
    'filled',
  ]),
  value: z
    .union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(500)).max(100)])
    .optional(),
  /** Another field of the same kind, compared instead of a value: an end `from` its start. */
  than: z.string().max(40).optional(),
});
export type Condition = z.infer<typeof Condition>;

/** Who asks, and what day it is there: what `me` and `today` stand for. */
export const Asker = z.object({
  me: z.string().max(80).optional(),
  day: z.iso.date().optional(),
});
export type Asker = z.infer<typeof Asker>;

const asked = {
  model: z.uuid(),
  /** All of them hold. */
  where: z.array(Condition).max(20).default([]),
  asker: Asker.default({}),
};
export const Query = z.object({
  ...asked,
  /** A field, or when the record was made. */
  order: z.object({ by: z.string().max(40), down: z.boolean().default(false) }).optional(),
  /** Where the previous page stopped. */
  after: z.string().max(2000).optional(),
  limit: z.number().int().min(1).max(200).default(50),
});
export type Query = z.input<typeof Query>;

export const Step = z.enum(['day', 'week', 'month', 'quarter', 'year']);
export type Step = z.infer<typeof Step>;
export const Measure = z.object({
  of: z.enum(['count', 'sum', 'average', 'min', 'max']),
  /** What is measured. Counting needs none. */
  field: z.string().max(40).optional(),
});
export type Measure = z.infer<typeof Measure>;
export const Part = z.object({ by: z.string().max(40), step: Step.optional() });
export type Part = z.infer<typeof Part>;
export const Summary = z.object({
  ...asked,
  measure: Measure.default({ of: 'count' }),
  /** Shared out by these, the first one first. */
  parts: z.array(Part).max(2).default([]),
});
export type Summary = z.input<typeof Summary>;

/** Several filters counted at once, each one added to what is common to all. */
export const Counts = z.object({
  ...asked,
  of: z.array(z.array(Condition).max(20)).min(1).max(40),
});
export type Counts = z.input<typeof Counts>;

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
export function conditionSql(
  fields: Field[],
  c: Condition,
  params: Params,
  asker: Asker = {},
): string {
  const field = fields.find((f) => f.key === c.field);
  if (!field) throw new KeteError('unknown_field', 400, { key: c.field });
  const wrong = () => new KeteError('bad_condition', 400, { key: c.field, is: c.is });
  const present = () => `values ? ${params.add(field.key)}::text`;
  if (c.is === 'empty') return `not (${present()})`;
  if (c.is === 'filled') return present();
  if (field.kind === 'file' || field.kind === 'lines') throw wrong();
  if (c.than) {
    const other = fields.find((f) => f.key === c.than);
    if (!other) throw new KeteError('unknown_field', 400, { key: c.than });
    const sign = { equal: '=', not: '<>', over: '>', under: '<', from: '>=', until: '<=' }[
      c.is as 'over'
    ];
    if (!sign || other.kind !== field.kind || !['number', 'money', 'date'].includes(field.kind))
      throw wrong();
    // A day against a moment: the days are what is compared.
    const days = field.kind === 'date' && other.kind === 'date' && field.time !== other.time;
    const read = (f: Field) =>
      days ? `left(${expression(f, params)}, 10)` : expression(f, params);
    return `${read(field)} ${sign} ${read(other)}`;
  }
  const list = 'multiple' in field && field.multiple;
  let v = c.value;
  if (v === undefined) throw wrong();
  if (field.kind === 'who') {
    // Asked by no one in particular, `me` is nobody.
    const real = (x: string) => (x === 'me' ? (asker.me ?? '') : x);
    if (typeof v === 'string') v = real(v);
    else if (Array.isArray(v)) v = v.map(real);
  }

  if (list) {
    const key = params.add(field.key);
    if (c.is === 'contains' && typeof v === 'string')
      return `coalesce(values -> ${key}::text, '[]') ? ${params.add(v)}::text`;
    if (c.is === 'any' && Array.isArray(v))
      return `coalesce(values -> ${key}::text, '[]') ?| ${params.add(v)}::text[]`;
    throw wrong();
  }
  if (field.kind === 'date') {
    const range = typeof v === 'string' ? dayRange(v, asker.day) : undefined;
    if (!range) throw wrong();
    // A day is a whole day: the hour only counts when the value has one.
    const sql = range.exact ? expression(field, params) : `left(${expression(field, params)}, 10)`;
    const first = () => `${params.add(range.first)}::text`;
    const last = () => `${params.add(range.last)}::text`;
    switch (c.is) {
      case 'equal':
        return `${sql} between ${first()} and ${last()}`;
      case 'not':
        return `(${sql} between ${first()} and ${last()}) is not true`;
      case 'from':
        return `${sql} >= ${first()}`;
      case 'until':
        return `${sql} <= ${last()}`;
      case 'over':
        return `${sql} > ${last()}`;
      case 'under':
        return `${sql} < ${first()}`;
      default:
        throw wrong();
    }
  }
  const sql = expression(field, params);
  if (c.is === 'any') {
    if (!Array.isArray(v) || ['number', 'money', 'checkbox'].includes(field.kind)) throw wrong();
    return `${sql} = any(${params.add(v)}::text[])`;
  }
  if (c.is === 'contains') {
    if ((field.kind !== 'text' && field.kind !== 'serial') || typeof v !== 'string') throw wrong();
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
      return field.kind === 'text' || field.kind === 'serial'
        ? `kete_fold(${sql}) = kete_fold(${right})`
        : `${sql} = ${right}`;
    case 'not':
      return `${sql} is distinct from ${right}`;
    default:
      if (field.kind !== 'number' && field.kind !== 'money' && field.kind !== 'text') throw wrong();
      return `${sql} ${{ over: '>', under: '<', from: '>=', until: '<=' }[c.is as 'over']} ${right}`;
  }
}

/** What is measured, as SQL, and the records whose value cannot join the others: another currency. */
export function measureSql(
  fields: Field[],
  { of, field: key }: Measure,
  params: Params,
): { value: string; apart: string } {
  if (of === 'count') return { value: 'count(*)::text', apart: '0' };
  const field = fields.find((f) => f.key === key);
  if (!field) throw new KeteError('unknown_field', 400, { key });
  const dated = field.kind === 'date' && (of === 'min' || of === 'max');
  if (field.kind !== 'number' && field.kind !== 'money' && !dated)
    throw new KeteError('bad_measure', 400, { key, of });
  const sql = expression(field, params);
  const act = { sum: 'sum', average: 'avg', min: 'min', max: 'max' }[of];
  if (field.kind !== 'money')
    return {
      value: of === 'average' ? `round(avg(${sql}), 2)::text` : `${act}(${sql})::text`,
      apart: '0',
    };
  // Two currencies are never added up.
  const same = `values -> ${params.add(field.key)}::text ->> 'currency' = ${params.add(field.currency)}::text`;
  return {
    value: `round(${act}(${sql}) filter (where ${same}), 2)::text`,
    apart: `(count(${sql}) filter (where not ${same}))::int`,
  };
}

/** A part as SQL: what it reads, and what it adds to `from` when a record is in several. */
export function partSql(
  fields: Field[],
  part: Part,
  name: string,
  params: Params,
): { key: string; from: string } {
  const field = fields.find((f) => f.key === part.by);
  if (!field) throw new KeteError('unknown_field', 400, { key: part.by });
  if (part.step && field.kind !== 'date') throw new KeteError('bad_part', 400, { key: part.by });
  if ('multiple' in field && field.multiple && field.kind !== 'file')
    return {
      key: `${name}.v`,
      from: `left join lateral jsonb_array_elements_text(values -> ${params.add(field.key)}::text) ${name}(v) on true`,
    };
  switch (field.kind) {
    case 'date':
      return {
        key: `date_trunc('${Step.parse(part.step ?? 'day')}', left(${expression(field, params)}, 10)::date)::date::text`,
        from: '',
      };
    case 'checkbox':
      return { key: `(${expression(field, params)})::text`, from: '' };
    case 'choice':
    case 'link':
    case 'who':
      return { key: expression(field, params), from: '' };
    case 'text':
      if (!field.long) return { key: expression(field, params), from: '' };
  }
  throw new KeteError('bad_part', 400, { key: part.by });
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
    if (
      ('multiple' in field && field.multiple) ||
      (field.kind === 'text' && field.long) ||
      field.kind === 'file' ||
      field.kind === 'lines'
    )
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
