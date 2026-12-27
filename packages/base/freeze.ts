// From a chosen step, a record no longer changes.
import { KeteError } from '@kete/core';
import { z } from 'zod';
import { type Access, hiddenKeys } from './access.ts';
import type { StoredField } from './fields.ts';
import type { Values } from './values.ts';

const Key = z.string().max(40);
export const Freeze = z.object({
  /** The choice that says where a record stands. */
  field: Key,
  /** The steps where it no longer changes. */
  at: z.array(z.string().max(60)).min(1).max(60),
  /** What is still written then: when it was paid, what was received. */
  open: z.array(Key).max(80).default([]),
});
export type Freeze = z.infer<typeof Freeze>;

/** Refuses what names a field or a step that is not there. */
export function checkFreeze(fields: StoredField[], freeze: Freeze | undefined): void {
  if (!freeze) return;
  const live = fields.filter((f) => !f.archived);
  const step = live.find((f) => f.key === freeze.field);
  const options = step?.kind === 'choice' && !step.multiple && !step.show ? step.options : [];
  if (
    !freeze.at.every((at) => options.includes(at)) ||
    !freeze.open.every((key) => live.some((f) => f.key === key))
  )
    throw new KeteError('freeze_wrong', 422, { key: freeze.field });
}

/** As someone may read it: not at all when its step is hidden from them. */
export function seenFreeze(access: Access, model: string, freeze: Freeze | undefined) {
  const hidden = hiddenKeys(access, model);
  if (!freeze || hidden.includes(freeze.field)) return undefined;
  return { ...freeze, open: freeze.open.filter((key) => !hidden.includes(key)) };
}

export const frozenError = (
  access: Access,
  model: string,
  fields: StoredField[],
  freeze: Freeze,
  values: Values,
) =>
  new KeteError(
    'record_frozen',
    409,
    hiddenKeys(access, model).includes(freeze.field)
      ? {}
      : {
          field: fields.find((f) => f.key === freeze.field)?.label ?? freeze.field,
          step: String(values[freeze.field]),
          open: freeze.open.filter((key) => !hiddenKeys(access, model).includes(key)),
        },
  );
