// Which field can play which part, and what a page needs. The same in a browser and on the server.
import type { Condition, Field, Measure } from '@kete/base';
import type { Shape, View } from './view.ts';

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

/** The field whose values are the steps a record goes through, when there is one. */
export const stepOf = (fields: Field[]) =>
  fields.find((f) => f.kind === 'choice' && !!f.step && one(f));

/** What one looks for every day, whatever the model: what is mine, and what comes soon. */
export interface Usual {
  id: string;
  what: 'mine' | 'soon';
  /** Named when there are several of its kind: « Start » and « End » are not the same question. */
  field: Field;
  alone: boolean;
  where: Condition[];
}
export function quickOf(fields: Field[]): Usual[] {
  const each = (
    what: Usual['what'],
    may: (f: Field) => boolean,
    where: (f: Field) => Condition[],
  ) => {
    const all = fields.filter(may).slice(0, 2);
    return all.map((field) => ({
      id: `${what}-${field.key}`,
      what,
      field,
      alone: all.length === 1,
      where: where(field),
    }));
  };
  return [
    ...each(
      'mine',
      (f) => f.kind === 'who',
      (f) => [
        one(f)
          ? { field: f.key, is: 'equal', value: 'me' }
          : { field: f.key, is: 'contains', value: 'me' },
      ],
    ),
    ...each('soon', fits.date, (f) => [
      { field: f.key, is: 'from', value: 'today' },
      { field: f.key, is: 'until', value: 'today+7' },
    ]),
  ];
}

/** What a page is for. Two of them gather views on a board; the others show one model. */
export const AIMS = [
  'home',
  'list',
  'steps',
  'calendar',
  'plan',
  'gallery',
  'results',
  'form',
] as const;
export type Aim = (typeof AIMS)[number];
export const onBoard = (aim: Aim) => aim === 'home' || aim === 'results';

/** What a page needs and this model does not have: said, rather than an empty page. */
export type Missing = 'model' | 'steps' | 'date' | 'dates' | 'picture';
export function missingFor(aim: Aim, fields: Field[] | undefined): Missing | undefined {
  // A board may be empty: what it shows is added to it.
  if (!fields) return onBoard(aim) ? undefined : 'model';
  const dates = fields.filter(fits.date).length;
  if (aim === 'steps' && !fields.some(fits.by)) return 'steps';
  if (aim === 'calendar' && !dates) return 'date';
  if (aim === 'plan' && dates < 2) return 'dates';
  if (aim === 'gallery' && !fields.some(fits.cover)) return 'picture';
  return undefined;
}
/** The shape a page opens in. */
export const SHAPE_OF: Partial<Record<Aim, Shape>> = {
  list: 'list',
  steps: 'columns',
  calendar: 'calendar',
  plan: 'timeline',
  gallery: 'gallery',
};

/** Another shape, with the fields it needs already chosen. */
export function shaped(view: View, shape: Shape, fields: Field[]): View {
  const next: View = { ...view, shape };
  const first = (may: (f: Field) => boolean, not?: string) =>
    fields.find((f) => may(f) && f.key !== not)?.key;
  const set = (key: 'by' | 'start' | 'end' | 'cover', value: string | undefined) => {
    if (!next[key] && value) next[key] = value;
  };
  if (shape === 'columns') {
    // The steps before any other choice: it is what moves on.
    set('by', first((f) => f.kind === 'choice' && !!f.step && one(f)) ?? first(fits.by));
  }
  if (shape === 'calendar' || shape === 'timeline') set('start', first(fits.date));
  if (shape === 'timeline') set('end', first(fits.date, next.start));
  if (shape === 'gallery') set('cover', first(fits.cover));
  if (shape === 'chart' && !next.parts.length) {
    const by = first(fits.by) ?? first(fits.part) ?? 'title';
    next.parts = [
      { by, ...(fields.find((f) => f.key === by)?.kind === 'date' ? { step: 'month' } : {}) },
    ];
  }
  return next;
}
/** A model as it is, before anyone asked anything of it. */
export const everyRecord = (model: string, shape: Shape = 'table'): View => ({
  name: '',
  model,
  shape,
  where: [],
  order: { by: 'created', down: true },
  fields: [],
  measure: { of: 'count' },
  parts: [],
  draw: 'bars',
});
