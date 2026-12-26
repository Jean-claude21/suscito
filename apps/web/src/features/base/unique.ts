import type { FieldKind } from '@kete/base';

/** One short value, that a record may have to itself. The module `base` checks the same. */
export const canBeUnique = (d: {
  kind: FieldKind;
  long?: boolean | undefined;
  multiple?: boolean | undefined;
}) =>
  (d.kind === 'text' && !d.long) ||
  d.kind === 'number' ||
  d.kind === 'date' ||
  (d.kind === 'link' && !d.multiple);
