import { z } from 'zod';
import { Condition } from './condition.ts';

/** Every model has this field: the name people call a record by. It is never removed nor hidden. */
export const TITLE = 'title';

const Key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const base = {
  key: Key,
  label: z.string().trim().min(1).max(60),
  /** What the field holds, for the people and the agents who fill it. */
  help: z.string().trim().max(200).optional(),
  required: z.boolean().default(false),
  /** Fields of one section are shown together, under its name. */
  section: z.string().trim().min(1).max(60).optional(),
  /** Asked only when all of these hold. What it held is kept while it is not. */
  show: z
    .array(
      z.object({
        field: Key,
        is: z.enum(['equal', 'not', 'any', 'empty', 'filled']),
        value: z
          .union([
            z.string().max(500),
            z.number(),
            z.boolean(),
            z.array(z.string().max(500)).max(60),
          ])
          .optional(),
      }),
    )
    .min(1)
    .max(3)
    .optional(),
};
/** Read on what a link leads to: the address of the customer, the price of the article. */
const Pull = z.strictObject({ by: Key, read: Key });
/** What a field holds before anyone writes in it. `now`: today, or whoever makes the record. */
export const Start = z.union([
  Pull,
  z.strictObject({ now: z.literal(true) }),
  z.strictObject({
    value: z.union([
      z.string().max(2000),
      z.number(),
      z.boolean(),
      z.array(z.string().max(500)).max(60),
      /** Of lines: what each one holds. */
      z.array(z.record(Key, z.union([z.string().max(500), z.number(), z.boolean()]))).max(60),
    ]),
  }),
]);
export type Start = z.infer<typeof Start>;
const start = Start.optional();
/** Worked out from other fields and from numbers. */
const Operation = z.strictObject({
  do: z.enum(['multiply', 'add', 'subtract']),
  of: z.array(z.union([Key, z.number()])).max(8),
});
/** What the records that lead here come to. */
export const Gather = z
  .array(
    z.strictObject({
      /** Added, or taken away. */
      way: z.enum(['add', 'less']).default('add'),
      model: z.uuid(),
      /** The link that leads here: one of its fields, or a column of these lines. */
      by: Key,
      lines: Key.optional(),
      /** What is added up, beside that link. Without it, they are counted. */
      of: Key.optional(),
      /** Only the records where all of these hold. */
      where: z.array(Condition).max(5).default([]),
    }),
  )
  .min(1)
  .max(6);
export type Gather = z.infer<typeof Gather>;
/** Or added up from a column of lines, or from other records. */
export const Calc = z.union([
  Operation,
  z.strictObject({ sum: Key, of: Key }),
  z.strictObject({ gather: Gather }),
]);
export type Calc = z.infer<typeof Calc>;
/**
 * Lines made of other lines: one for each value of a column, the amounts beside it added up. What each
 * column takes, and the field of the record it comes to: a part of the whole keeps the same shape.
 */
export const Grouping = z.strictObject({
  /** The lines it reads. Empty: whoever asks may not see them. */
  group: z.union([Key, z.literal('')]),
  by: z.union([Key, z.literal('')]),
  take: z.array(z.strictObject({ as: Key, from: Key, whole: Key.optional() })).max(20),
});
export type Grouping = z.infer<typeof Grouping>;
const calc = Calc.optional();
/** Once that field is filled, what it holds is taken instead of the calculation. */
const instead = Key.optional();

const unit = z.string().trim().max(12).optional();
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .default('EUR');
const options = z.array(z.string().trim().min(1).max(60)).min(1).max(60);

const cell = {
  key: Key,
  label: base.label,
  help: base.help,
  required: base.required,
  start: Pull.optional(),
};
/** So many per cent of an amount of the record. All parts together, it is that amount to the last cent. */
const Share = z.strictObject({ share: Key, by: Key });
const counted = {
  calc: z.union([Operation, Share]).optional(),
  total: z.boolean().optional(),
};
/** What each line holds. A calculated column reads those before it. */
export const Column = z.discriminatedUnion('kind', [
  z.object({ ...cell, kind: z.literal('text') }),
  z.object({
    ...cell,
    ...counted,
    kind: z.literal('number'),
    unit,
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  z.object({ ...cell, ...counted, kind: z.literal('money'), currency }),
  z.object({ ...cell, kind: z.literal('date') }),
  z.object({ ...cell, kind: z.literal('choice'), options }),
  z.object({ ...cell, kind: z.literal('checkbox') }),
  z.object({ ...cell, kind: z.literal('link'), model: z.uuid() }),
]);
export type Column = z.infer<typeof Column>;

/** Two records never have the same value there. */
const unique = z.boolean().optional();

export const Field = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('text'),
    unique,
    start,
    long: z.boolean().default(false),
    format: z.enum(['plain', 'email', 'phone', 'url']).default('plain'),
  }),
  z.object({
    ...base,
    kind: z.literal('number'),
    unique,
    start,
    calc,
    instead,
    unit,
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  z.object({
    ...base,
    kind: z.literal('money'),
    start,
    calc,
    instead,
    currency,
  }),
  z.object({
    ...base,
    kind: z.literal('date'),
    unique,
    start,
    time: z.boolean().default(false),
  }),
  z.object({
    ...base,
    kind: z.literal('choice'),
    start,
    options,
    multiple: z.boolean().default(false),
    /** Where a record stands: made to move on, so an agent moves it without asking who set it. */
    step: z.boolean().optional(),
  }),
  z.object({ ...base, kind: z.literal('checkbox'), start }),
  z.object({
    ...base,
    kind: z.literal('link'),
    unique,
    start,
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
  z.object({ ...base, kind: z.literal('who'), start, multiple: z.boolean().default(false) }),
  /** Several lines, each with the same columns. */
  z.object({
    ...base,
    kind: z.literal('lines'),
    start,
    calc: Grouping.optional(),
    columns: z
      .array(Column)
      .min(1)
      .max(20)
      .refine((list) => new Set(list.map((c) => c.key)).size === list.length, 'duplicate_key'),
  }),
  /** A number no other record of the model ever has: `DEV-2026-0001`. */
  z.object({
    ...base,
    kind: z.literal('serial'),
    prefix: z.string().trim().max(12).default(''),
    /** The year is in it, and each one starts again at one. */
    yearly: z.boolean().default(false),
    digits: z.number().int().min(1).max(8).default(4),
  }),
]);
export type Field = z.infer<typeof Field>;
/** Whether a field is never written by anyone: it is worked out, or numbered. */
export const isDerived = (f: Field) => f.kind === 'serial' || ('calc' in f && !!f.calc);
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

const List = z
  .array(Field)
  .max(80)
  .refine((list) => new Set(list.map((f) => f.key)).size === list.length, 'duplicate_key')
  // A long text and a list are not one value to hold.
  .refine((list) => list.every((f) => !isUnique(f) || canBeUnique(f)), 'unique_impossible');

/** What only a record has: a form filled once has nothing to work out nor to number. */
const ofRecord = (f: Field) =>
  f.kind === 'lines' ||
  f.kind === 'serial' ||
  !!f.show ||
  ('start' in f && !!f.start) ||
  isDerived(f);

/** A list of fields, keys unique. */
export const Fields = List.refine((list) => !list.some(ofRecord), 'only_in_model');

/** The fields of a model: a list that holds a short, required title. */
export const ModelFields = List.refine((list) => {
  const title = list.find((f) => f.key === TITLE);
  return title?.kind === 'text' && !title.long;
}, 'title_missing').transform((list) =>
  list.map((f) => (f.key === TITLE ? { ...f, required: true } : f)),
);

/** What a new list of fields would break. Old records stay readable: a kind never changes. */
export function fieldsProblem(before: Field[], after: Field[]): { key: string } | undefined {
  for (const f of after) {
    const old = before.find((o) => o.key === f.key);
    if (!old) continue;
    if (old.kind !== f.kind) return { key: f.key };
    if (old.kind === 'link' && f.kind === 'link' && old.model !== f.model) return { key: f.key };
    if (old.kind === 'lines' && f.kind === 'lines')
      for (const c of f.columns) {
        const was = old.columns.find((o) => o.key === c.key);
        if (
          was &&
          (was.kind !== c.kind || (was.kind === 'link' && was.model !== (c as typeof was).model))
        )
          return { key: f.key };
      }
    if ('multiple' in old && 'multiple' in f && old.multiple !== f.multiple) return { key: f.key };
  }
  return undefined;
}

/** Where a list of fields leads to other records: by a field, or by a column of its lines. */
export const linksIn = (fields: StoredField[]) =>
  fields.flatMap((f): { key: string; column?: string; model: string }[] =>
    f.archived
      ? []
      : f.kind === 'link'
        ? [{ key: f.key, model: f.model }]
        : f.kind === 'lines'
          ? f.columns.flatMap((c) =>
              c.kind === 'link' ? [{ key: f.key, column: c.key, model: c.model }] : [],
            )
          : [],
  );
