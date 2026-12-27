import type { Column, Field, Value } from '@kete/base';

/** A column of lines, written and read as a field would be. */
export const asField = ({ start: _, ...c }: Column): Field =>
  ({
    ...c,
    calc: undefined,
    format: 'plain',
    long: false,
    multiple: false,
    time: false,
  }) as unknown as Field;

/** A value read on another record, as this field would hold it. */
export function heldBy(to: Field, value: Value | undefined): Value | undefined {
  if (value === undefined) return undefined;
  if (to.kind === 'money') {
    const amount = typeof value === 'object' && 'amount' in value ? value : undefined;
    if (amount) return amount.currency === to.currency ? amount : undefined;
    return typeof value === 'number'
      ? { amount: value.toFixed(2), currency: to.currency }
      : undefined;
  }
  if (to.kind === 'text' && Array.isArray(value)) return undefined;
  if ('multiple' in to && to.multiple && !Array.isArray(value)) return [value as string];
  return value;
}
