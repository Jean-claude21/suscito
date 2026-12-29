import type { Condition, Field } from '@kete/base';
import type { Shape } from '@kete/views';
import { fits } from '@kete/views/fits';
import { following, type Step } from '@kete/displays';
import type { IconName } from '@kete/ui';

export { everyRecord, fits, shaped } from '@kete/views/fits';

export const SHAPES: [Shape, IconName][] = [
  ['list', 'list'],
  ['table', 'table'],
  ['columns', 'columns'],
  ['calendar', 'calendar'],
  ['timeline', 'timeline'],
  ['gallery', 'image'],
  ['chart', 'chart'],
  ['number', 'hash'],
];
export const shapeIcon = (shape: Shape): IconName => SHAPES.find(([s]) => s === shape)![1];

/** What a shape needs and this model does not have: said, rather than an empty view. */
export const lacks = (shape: Shape, fields: Field[]): 'date' | 'choice' | undefined =>
  (shape === 'calendar' || shape === 'timeline') && !fields.some(fits.date)
    ? 'date'
    : shape === 'columns' && !fields.some(fits.by)
      ? 'choice'
      : undefined;

/** The records of one part of a chart. */
export function partOf(field: Field, key: string | null, step?: Step): Condition[] {
  if (key === null) return [{ field: field.key, is: 'empty' }];
  if (field.kind === 'date')
    return [
      { field: field.key, is: 'from', value: key },
      { field: field.key, is: 'under', value: following(key, step ?? 'day') },
    ];
  if (field.kind === 'checkbox') return [{ field: field.key, is: 'equal', value: key === 'true' }];
  if ('multiple' in field && field.multiple) return [{ field: field.key, is: 'any', value: [key] }];
  return [{ field: field.key, is: 'equal', value: key }];
}
/** Among many side by side, the one chosen is never out of the screen. */
export const inSight = (e: HTMLElement | null) =>
  e?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
/** What a record says when it is in a column. */
export const inColumn = (field: Field, key: string) =>
  key === '' ? null : field.kind === 'checkbox' ? key === 'true' : key;
