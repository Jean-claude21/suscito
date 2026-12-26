import { Condition, type Field, Measure, Part } from '@kete/base';
import { z } from 'zod';

export const SHAPES = [
  'table',
  'columns',
  'calendar',
  'timeline',
  'gallery',
  'chart',
  'number',
] as const;
export type Shape = (typeof SHAPES)[number];

const Key = z.string().max(40);
export const View = z.object({
  name: z.string().trim().min(1).max(60),
  model: z.uuid(),
  shape: z.enum(SHAPES).default('table'),
  /** All of them hold. */
  where: z.array(Condition).max(20).default([]),
  order: z.object({ by: Key, down: z.boolean().default(false) }).optional(),
  /** What is shown of each record beside its title. None: the shape chooses. */
  fields: z.array(Key).max(40).default([]),
  /** Columns: the field whose values are the columns. */
  by: Key.optional(),
  /** Calendar and timeline. */
  start: Key.optional(),
  end: Key.optional(),
  /** Gallery: the picture. */
  cover: Key.optional(),
  /** Chart and number. */
  measure: Measure.default({ of: 'count' }),
  parts: z.array(Part).max(2).default([]),
  draw: z.enum(['bars', 'line']).default('bars'),
});
export type View = z.infer<typeof View>;
export type ViewInput = z.input<typeof View>;

const one = (f: Field) => !('multiple' in f && f.multiple);
/** Whether a field can play this part in a shape: what a form proposes, and what is checked. */
export const fits = {
  by: (f: Field) => f.kind === 'checkbox' || ((f.kind === 'choice' || f.kind === 'who') && one(f)),
  date: (f: Field) => f.kind === 'date',
  cover: (f: Field) => f.kind === 'file',
  part: (f: Field) =>
    ['date', 'checkbox', 'choice', 'link', 'who'].includes(f.kind) ||
    (f.kind === 'text' && !f.long),
  measure: (f: Field, of: Measure['of']) =>
    f.kind === 'number' ||
    f.kind === 'money' ||
    (f.kind === 'date' && (of === 'min' || of === 'max')),
};

/**
 * What a view can still ask of these fields. `lost`: something it relied on is gone, or is not for who
 * looks. A shape that no longer holds becomes a table, never an error.
 */
export function usable(view: View, fields: Field[]): { view: View; lost: boolean } {
  let lost = false;
  const field = (key: string | undefined, may: (f: Field) => boolean = () => true) => {
    if (key === undefined) return undefined;
    const f = fields.find((f) => f.key === key);
    if (f && may(f)) return key;
    lost = true;
    return undefined;
  };
  const measured =
    view.measure.of === 'count' ||
    !!field(view.measure.field ?? '', (f) => fits.measure(f, view.measure.of));
  const { order, by, start, end, cover, ...rest } = view;
  const roles = {
    by: field(by, fits.by),
    start: field(start, fits.date),
    end: field(end, fits.date),
    cover: field(cover, fits.cover),
  };
  const next: View = {
    ...rest,
    ...Object.fromEntries(Object.entries(roles).filter(([, key]) => key)),
    where: view.where.filter((c) => field(c.field)),
    fields: view.fields.filter((key) => field(key)),
    parts: view.parts
      .filter((p) => field(p.by, fits.part))
      // A step only means something for a date.
      .map((p) => (fields.find((f) => f.key === p.by)?.kind === 'date' ? p : { by: p.by })),
    ...(order && (order.by === 'created' || field(order.by)) ? { order } : {}),
  };
  const holds = {
    table: true,
    gallery: true,
    columns: !!next.by,
    calendar: !!next.start,
    timeline: !!next.start,
    chart: measured && next.parts.length > 0,
    number: measured,
  }[view.shape];
  if (holds) return { view: next, lost };
  return { view: { ...next, shape: 'table', measure: { of: 'count' } }, lost: true };
}
