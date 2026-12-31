import type { Scoped } from '@kete/core';
import { type Access, hiddenKeys, ownOnly, readMany, sees } from '@kete/base';
import { RECORD_MOVED } from './domain.ts';
import type { Fact } from './model.ts';

/**
 * What moved in the base, as one person may know it. A case is a page of its own: that something
 * moved is told there, but which record and what of it only to whoever sees that record.
 */
export async function within<F extends Fact>(tx: Scoped, access: Access, facts: F[]): Promise<F[]> {
  const moved = facts.filter((f) => f.name === RECORD_MOVED);
  const own = moved.filter((f) => ownOnly(access, f.values.model_id as string));
  const theirs = own.length
    ? await readMany(
        tx,
        access,
        own.map((f) => f.values.record as string),
      )
    : new Map();
  return facts.map((f) => {
    if (f.name !== RECORD_MOVED) return f;
    const model = f.values.model_id as string;
    if (!sees(access, model) || (ownOnly(access, model) && !theirs.has(f.values.record as string)))
      return { ...f, values: { closed: true, change: f.values.change } };
    // Fields are told by their labels: with some of them hidden, none is named.
    return hiddenKeys(access, model).length ? { ...f, values: { ...f.values, fields: [] } } : f;
  });
}
