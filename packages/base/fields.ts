import { z } from 'zod';

/** Every model has this field: the name people call a record by. It is never removed nor hidden. */
export const TITLE = 'title';

const Key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const base = {
  key: Key,
  label: z.string().trim().min(1).max(60),
  /** What the field holds, for the people and the agents who fill it. */
  help: z.string().trim().max(200).optional(),
  required: z.boolean().default(false),
};
/** Two records never have the same value there. */
const unique = z.boolean().optional();

export const Field = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('text'),
    unique,
    long: z.boolean().default(false),
    format: z.enum(['plain', 'email', 'phone', 'url']).default('plain'),
  }),
  z.object({
    ...base,
    kind: z.literal('number'),
    unique,
    unit: z.string().trim().max(12).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  z.object({
    ...base,
    kind: z.literal('money'),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default('EUR'),
  }),
  z.object({ ...base, kind: z.literal('date'), unique, time: z.boolean().default(false) }),
  z.object({
    ...base,
    kind: z.literal('choice'),
    options: z.array(z.string().trim().min(1).max(60)).min(1).max(60),
    multiple: z.boolean().default(false),
    /** Where a record stands: made to move on, so an agent moves it without asking who set it. */
    step: z.boolean().optional(),
  }),
  z.object({ ...base, kind: z.literal('checkbox') }),
  z.object({
    ...base,
    kind: z.literal('link'),
    unique,
    model: z.uuid(),
    multiple: z.boolean().default(false),
  }),
  // What these two name lives in the application, that says whether it exists.
  z.object({
    ...base,
    kind: z.literal('file'),
    multiple: z.boolean().default(false),
    /** Only pictures. */
    pictures: z.boolean().default(false),
  }),
  /** A person or an agent. */
  z.object({ ...base, kind: z.literal('who'), multiple: z.boolean().default(false) }),
]);
export type Field = z.infer<typeof Field>;
export const isUnique = (f: Field) => 'unique' in f && !!f.unique;
/** Whether a field holds one short value, that a record may have to itself. */
export const canBeUnique = (f: { kind: FieldKind; long?: boolean; multiple?: boolean }) =>
  (f.kind === 'text' && !f.long) ||
  f.kind === 'number' ||
  f.kind === 'date' ||
  (f.kind === 'link' && !f.multiple);
export type FieldInput = z.input<typeof Field>;
export type FieldKind = Field['kind'];

/**
 * A field as kept: one that leaves the form is archived with its kind, so its old values still read
 * if it ever comes back.
 */
export type StoredField = Field & { archived?: true };

/** A list of fields, keys unique. */
export const Fields = z
  .array(Field)
  .max(80)
  .refine((list) => new Set(list.map((f) => f.key)).size === list.length, 'duplicate_key')
  // A long text and a list are not one value to hold.
  .refine((list) => list.every((f) => !isUnique(f) || canBeUnique(f)), 'unique_impossible');

/** The fields of a model: a list that holds a short, required title. */
export const ModelFields = Fields.refine((list) => {
  const title = list.find((f) => f.key === TITLE);
  return title?.kind === 'text' && !title.long;
}, 'title_missing').transform((list) =>
  list.map((f) => (f.key === TITLE ? { ...f, required: true } : f)),
);

/** A value as stored. A cleared value is removed, never kept as null. */
export type Value = string | number | boolean | string[] | { amount: string; currency: string };
export type Values = Record<string, Value>;

export type ValueProblem = {
  code: 'unknown_field' | 'required' | 'bad_value';
  key: string;
  /** What would be accepted, so an agent can correct itself. */
  expected?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function realDay(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/** An exact amount as text with two decimals: never a float that rounds. */
export function exactAmount(raw: unknown): string | undefined {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(text);
  return m ? `${m[1]}${m[2]!.replace(/^0+(?=\d)/, '')}.${(m[3] ?? '').padEnd(2, '0')}` : undefined;
}

/** What a field accepts, in words an agent can follow. */
export function expected(field: Field): string {
  switch (field.kind) {
    case 'text':
      return field.format === 'plain' ? 'text' : `text, ${field.format}`;
    case 'number':
      return `number${field.min === undefined ? '' : `, at least ${field.min}`}${field.max === undefined ? '' : `, at most ${field.max}`}`;
    case 'money':
      return `amount such as 1250.50, in ${field.currency}`;
    case 'date':
      return field.time ? 'YYYY-MM-DDTHH:MM' : 'YYYY-MM-DD';
    case 'choice':
      return `${field.multiple ? 'some of' : 'one of'}: ${field.options.join(', ')}`;
    case 'checkbox':
      return 'true or false';
    case 'link':
      return field.multiple ? 'list of record ids' : 'record id';
    case 'file': {
      const what = field.pictures ? 'picture' : 'file';
      return field.multiple ? `list of ids of ${what}s` : `id of a ${what}`;
    }
    case 'who':
      return field.multiple ? 'list of ids of people or agents' : 'id of a person or an agent';
  }
}

/** Checks one value; returns its stored form, or undefined when the field refuses it. */
export function readValue(field: Field, raw: unknown): Value | undefined {
  switch (field.kind) {
    case 'text': {
      if (typeof raw !== 'string') return undefined;
      const text = raw.replace(/\r\n/g, '\n').trim();
      if (!text || text.length > (field.long ? 20_000 : 500)) return undefined;
      if (!field.long && text.includes('\n')) return undefined;
      if (field.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return undefined;
      if (field.format === 'phone' && text.replace(/\D/g, '').length < 5) return undefined;
      if (field.format === 'url' && !/^https?:\/\/\S+$/i.test(text)) return undefined;
      return field.format === 'email' ? text.toLowerCase() : text;
    }
    case 'number':
      return typeof raw === 'number' &&
        Number.isFinite(raw) &&
        raw >= (field.min ?? -Infinity) &&
        raw <= (field.max ?? Infinity)
        ? raw
        : undefined;
    case 'money': {
      const given =
        typeof raw === 'object' && raw !== null
          ? (raw as { amount?: unknown; currency?: unknown })
          : { amount: raw, currency: field.currency };
      const amount = exactAmount(given.amount);
      const currency = given.currency ?? field.currency;
      return amount && typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)
        ? { amount, currency }
        : undefined;
    }
    case 'date': {
      if (typeof raw !== 'string') return undefined;
      const [day = '', hour] = raw.trim().split('T');
      if (!realDay(day)) return undefined;
      if (!field.time) return hour === undefined ? day : undefined;
      if (hour === undefined) return `${day}T00:00`;
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(hour) ? `${day}T${hour}` : undefined;
    }
    case 'choice': {
      const list = field.multiple ? raw : [raw];
      if (!Array.isArray(list) || !list.length) return undefined;
      if (!list.every((x) => field.options.includes(x as string))) return undefined;
      return field.multiple ? [...new Set(list as string[])] : (list[0] as string);
    }
    case 'checkbox':
      return typeof raw === 'boolean' ? raw : undefined;
    case 'file':
    case 'who':
    case 'link': {
      const list = field.multiple ? raw : [raw];
      if (!Array.isArray(list) || !list.length || list.length > 200) return undefined;
      if (!list.every((x) => typeof x === 'string' && UUID.test(x))) return undefined;
      const ids = [...new Set((list as string[]).map((x) => x.toLowerCase()))];
      return field.multiple ? ids : ids[0]!;
    }
  }
}

/**
 * Applies a patch, field by field; `null` clears a value. Returns every problem at once, so whoever
 * fills the form corrects it in one go. A required field asked for later is only claimed when a
 * record is created or when that very field is cleared.
 */
export function applyValues(
  fields: Field[],
  current: Values,
  patch: Record<string, unknown>,
  creating = false,
): { values: Values; problems: ValueProblem[] } {
  const values: Values = { ...current };
  const problems: ValueProblem[] = [];
  for (const [key, raw] of Object.entries(patch)) {
    const field = fields.find((f) => f.key === key);
    if (!field) {
      problems.push({ code: 'unknown_field', key });
      continue;
    }
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) {
      delete values[key];
      continue;
    }
    const value = readValue(field, raw);
    if (value === undefined) problems.push({ code: 'bad_value', key, expected: expected(field) });
    else values[key] = value;
  }
  for (const f of fields)
    if (
      f.required &&
      values[f.key] === undefined &&
      (creating || f.key in patch) &&
      !problems.some((p) => p.key === f.key)
    )
      problems.push({ code: 'required', key: f.key, expected: expected(f) });
  return { values, problems };
}

/** What a new list of fields would break. Old records stay readable: a kind never changes. */
export function fieldsProblem(before: Field[], after: Field[]): { key: string } | undefined {
  for (const f of after) {
    const old = before.find((o) => o.key === f.key);
    if (!old) continue;
    if (old.kind !== f.kind) return { key: f.key };
    if (old.kind === 'link' && f.kind === 'link' && old.model !== f.model) return { key: f.key };
    if ('multiple' in old && 'multiple' in f && old.multiple !== f.multiple) return { key: f.key };
  }
  return undefined;
}

/** The fields as a JSON Schema: what an agent is asked to fill. */
export function asJsonSchema(fields: Field[]): Record<string, unknown> {
  const one = (f: Field): Record<string, unknown> => {
    const text = [f.label, f.help, expected(f), isUnique(f) && 'no two records have the same']
      .filter(Boolean)
      .join('. ');
    switch (f.kind) {
      case 'number':
        return { type: 'number', description: text };
      case 'checkbox':
        return { type: 'boolean', description: text };
      case 'choice': {
        const option = { type: 'string', enum: f.options };
        return f.multiple
          ? { type: 'array', items: option, description: text }
          : { ...option, description: text };
      }
      case 'file':
      case 'who':
      case 'link':
        return f.multiple
          ? { type: 'array', items: { type: 'string' }, description: text }
          : { type: 'string', description: text };
      default:
        return { type: 'string', description: text };
    }
  };
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map((f) => [f.key, one(f)])),
    required: fields.filter((f) => f.required).map((f) => f.key),
  };
}
