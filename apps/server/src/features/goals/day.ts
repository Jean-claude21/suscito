import type { Scoped } from '@kete/core';
import type { Work } from '@kete/work';

/** The day it is for this person. */
export const dayOf = async (tx: Scoped, work: Pick<Work, 'zoneOf'>, person: string) =>
  new Date().toLocaleDateString('sv', {
    timeZone: await work.zoneOf(tx, person),
    dateStyle: 'short',
  });
