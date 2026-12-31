import type { Field, Value, Values } from '@kete/base';
import type { ReactNode } from 'react';

/** A record, as a shape needs it. */
export interface Row {
  id: string;
  title: string;
  values: Values;
}
/** What only the application knows how to draw. */
export interface Draw {
  value(field: Field, value: Value): ReactNode;
  /** The address of a picture. */
  picture(file: string): string;
}
/** Says on the page which record stands there. */
export const named = (row: Row) => ({ 'data-row': row.id, 'data-name': row.title });
export const TITLE = 'title';
export const held = (row: Row, field: Field): Value | undefined => row.values[field.key];
