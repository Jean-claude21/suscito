import type { Condition, Field, Measure } from '@kete/base';
import type { Shape, View } from '@kete/views';
import { following, type Step } from '@kete/displays';
import type { IconName } from '@kete/ui';

export const SHAPES: [Shape, IconName][] = [
  ['table', 'table'],
  ['columns', 'columns'],
  ['calendar', 'calendar'],
  ['timeline', 'timeline'],
  ['gallery', 'image'],
  ['chart', 'chart'],
  ['number', 'hash'],
];

const one = (f: Field) => !('multiple' in f && f.multiple);
/** Which fields can play each part. The module `views` checks the same when it keeps one. */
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
/** What a shape needs and this model does not have: said, rather than an empty view. */
export const lacks = (shape: Shape, fields: Field[]): 'date' | 'choice' | undefined =>
  (shape === 'calendar' || shape === 'timeline') && !fields.some(fits.date)
    ? 'date'
    : shape === 'columns' && !fields.some(fits.by)
      ? 'choice'
      : undefined;

/** Another shape, with the fields it needs already chosen. */
export function shaped(view: View, shape: Shape, fields: Field[]): View {
  const next: View = { ...view, shape };
  const first = (may: (f: Field) => boolean, not?: string) =>
    fields.find((f) => may(f) && f.key !== not)?.key;
  const set = (key: 'by' | 'start' | 'end' | 'cover', value: string | undefined) => {
    if (!next[key] && value) next[key] = value;
  };
  if (shape === 'columns') set('by', first(fits.by));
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

/** The records of one part of a chart. */
export function partOf(field: Field, key: string | null, step?: Step): Condition[] {
  if (key === null) return [{ field: field.key, is: 'empty' }];
  if (field.kind === 'date')
    return [
      { field: field.key, is: 'from', value: key },
      { field: field.key, is: 'under', value: following(key, step ?? 'day') },
    ];
  if (field.kind === 'checkbox') return [{ field: field.key, is: 'equal', value: key === 'true' }];
  if (!one(field)) return [{ field: field.key, is: 'any', value: [key] }];
  return [{ field: field.key, is: 'equal', value: key }];
}
/** What a record says when it is in a column. */
export const inColumn = (field: Field, key: string) =>
  key === '' ? null : field.kind === 'checkbox' ? key === 'true' : key;
