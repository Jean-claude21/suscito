// What an agent may put before a person: a description, never code.
import { Field, Fields } from '@kete/base';
import { z } from 'zod';

const Key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const Line = z.string().trim().min(1).max(300);
const head = {
  title: z.string().trim().max(120).optional(),
  note: z.string().trim().max(600).optional(),
};
const alone = <T>(list: T[], of: (one: T) => string) => new Set(list.map(of)).size === list.length;

/** A column holds a field, or is worked out from those before it. */
export const Column = z
  .object({
    key: Key,
    label: z.string().trim().min(1).max(60),
    kind: z.enum(['text', 'number', 'money', 'date', 'choice', 'checkbox']).default('text'),
    unit: z.string().trim().max(12).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    options: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
    /** The person may correct it. */
    editable: z.boolean().default(false),
    calc: z
      .object({
        do: z.enum(['multiply', 'add', 'subtract']),
        of: z
          .array(z.union([Key, z.number()]))
          .min(2)
          .max(10),
      })
      .optional(),
    total: z.boolean().default(false),
  })
  .refine((c) => c.kind !== 'choice' || !!c.options?.length, 'a choice needs its options')
  .refine((c) => !c.calc || !c.editable, 'a calculated column is not editable')
  .refine((c) => !(c.calc || c.total) || counts(c.kind), 'only numbers and amounts are counted');
export type Column = z.output<typeof Column>;
const counts = (kind: string) => kind === 'number' || kind === 'money';

export const Mark = z.object({
  /** From the left and from the top, in hundredths of the picture. */
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  text: Line,
});
export type Mark = z.output<typeof Mark>;

const Form = z.object({
  kind: z.literal('form'),
  ...head,
  fields: Fields.refine((f) => f.length > 0 && f.length <= 30, 'from 1 to 30 fields'),
  values: z.record(z.string(), z.unknown()).default({}),
});
const Choices = z.object({
  kind: z.literal('choices'),
  ...head,
  options: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        detail: Line.optional(),
        picture: z.uuid().optional(),
      }),
    )
    .min(2)
    .max(20)
    .refine((all) => alone(all, (o) => o.label), 'two options have the same label'),
  multiple: z.boolean().default(false),
  /** Labels taken from the start. */
  picked: z.array(z.string()).default([]),
});
const Table = z
  .object({
    kind: z.literal('table'),
    ...head,
    columns: z
      .array(Column)
      .min(1)
      .max(12)
      .refine((all) => alone(all, (c) => c.key), 'two columns have the same key'),
    rows: z.array(z.record(z.string(), z.unknown())).max(200),
    /** The person may add lines, or take some away. */
    add: z.boolean().default(false),
    remove: z.boolean().default(false),
  })
  .superRefine(({ columns }, ctx) => {
    columns.forEach((c, i) => {
      for (const of of c.calc?.of ?? []) {
        if (typeof of === 'number') continue;
        const from = columns.slice(0, i).find((x) => x.key === of);
        if (!from || !counts(from.kind))
          ctx.addIssue({
            code: 'custom',
            path: ['columns', i, 'calc'],
            message: `« ${of} » is not a column of numbers or amounts before this one`,
          });
      }
    });
  });
const Steps = z.object({
  kind: z.literal('steps'),
  ...head,
  steps: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        detail: Line.optional(),
        state: z.enum(['todo', 'doing', 'done']).optional(),
      }),
    )
    .min(1)
    .max(40)
    .refine((all) => alone(all, (s) => s.label), 'two steps have the same label'),
});
const Moment = z.string().regex(/^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/);
const Slots = z.object({
  kind: z.literal('slots'),
  ...head,
  slots: z
    .array(z.object({ from: Moment, to: Moment.optional(), note: Line.optional() }))
    .min(1)
    .max(60)
    .refine((all) => alone(all, (s) => s.from), 'two slots begin at the same time')
    .refine(
      (all) => all.every((s) => real(s.from) && (!s.to || (real(s.to) && s.to > s.from))),
      'a slot has a real day, and ends after it begins',
    ),
});
const Text = z.object({
  kind: z.literal('text'),
  ...head,
  text: z.string().trim().min(1).max(20_000),
});
const Chart = z
  .object({
    kind: z.literal('chart'),
    ...head,
    labels: z.array(z.string().trim().min(1).max(60)).min(1).max(100),
    series: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(60),
          values: z.array(z.number().nullable()),
        }),
      )
      .min(1)
      .max(6)
      .refine((all) => alone(all, (s) => s.name), 'two series have the same name'),
    unit: z.string().trim().max(12).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    /** Along time, the bars stand, or make a line. */
    along: z.enum(['names', 'time']).default('names'),
    line: z.boolean().default(false),
  })
  .refine(
    (c) => c.series.every((s) => s.values.length === c.labels.length),
    'each series needs one value for each label',
  );
const Picture = z.object({
  kind: z.literal('picture'),
  ...head,
  file: z.uuid(),
  marks: z.array(Mark).max(30).default([]),
});

/** What deserves someone's attention, each with where it is and what can be asked about it. */
const Points = z.object({
  kind: z.literal('points'),
  ...head,
  points: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        detail: z.string().trim().min(1).max(500).optional(),
        tone: z.enum(['plain', 'waits', 'wrong', 'good']).default('plain'),
        /** Where it can be read in full. */
        about: z
          .object({
            kind: z.enum(['case', 'record', 'request']),
            id: z.uuid(),
            /** Of a record: filled in by whoever checks that it is there. */
            model: z.uuid().optional(),
          })
          .optional(),
        /** What the person may ask in one press, said as they would say it. */
        offers: z.array(z.string().trim().min(1).max(80)).max(3).default([]),
      }),
    )
    .min(1)
    .max(7)
    .refine((all) => alone(all, (p) => p.label), 'two points have the same label'),
});
export const Piece = z.discriminatedUnion('kind', [
  Form,
  Choices,
  Table,
  Steps,
  Slots,
  Text,
  Chart,
  Picture,
  Points,
]);
export type Piece = z.output<typeof Piece>;
export type PieceKind = Piece['kind'];
export type PieceOf<K extends PieceKind> = Extract<Piece, { kind: K }>;

/** Those a person can answer; the others are only looked at. */
export const ASKS: PieceKind[] = ['form', 'choices', 'table', 'steps', 'slots', 'text', 'picture'];
/** Those that show something without waiting for an answer. */
export const SHOWS: PieceKind[] = ['table', 'steps', 'text', 'chart', 'picture', 'points'];

function real(moment: string) {
  const day = moment.slice(0, 10);
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** The column as a field, to read what is written in it. */
export const fieldOf = (c: Column): Field =>
  Field.parse({
    kind: c.kind,
    key: c.key,
    label: c.label,
    ...(c.kind === 'number' && c.unit ? { unit: c.unit } : {}),
    ...(c.kind === 'money' && c.currency ? { currency: c.currency } : {}),
    ...(c.kind === 'choice' ? { options: c.options } : {}),
  });
