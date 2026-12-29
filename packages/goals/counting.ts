import type { Access, Base, Condition, Entry } from '@kete/base';
import { beyond, KeteError, type Scoped } from '@kete/core';
import type { Count } from './goal.ts';

const ALL: Access = { level: 'manage' };
/** Enough to be read; beyond, one looks in the base itself. */
const LOOKED = 200;

/** Read in full: a total is the same for all those who see the goal. */
export interface Figure {
  /** Null: nothing to count yet. */
  value: number | null;
  /** The records counted, and those looked at. */
  kept: number;
  of: number;
  /** Left out of a sum: another currency. */
  apart: number;
}
/** A record left out, and the first condition it does not meet. */
export interface Left {
  record: Entry;
  because: Condition;
}
export interface Counted {
  figure: Figure;
  kept: Entry[];
  left: Left[];
  /** There are more records than those read here. */
  more: boolean;
}

/** The day it begins is a condition as any other. */
const looked = ({ since, where }: Count, start: string): Condition[] => [
  ...(since ? [{ field: since, is: 'from' as const, value: start }] : []),
  ...where,
];
const round = (n: number) => Math.round(n * 100) / 100;

export function createCounting(base: Base) {
  async function figure(tx: Scoped, c: Count, start: string, day: string): Promise<Figure> {
    const where = looked(c, start);
    return beyond(tx, async () => {
      if (c.of === 'share') {
        const [of = 0, kept = 0] = await base.counts(tx, ALL, {
          model: c.model,
          where,
          of: [[], c.good],
          asker: { day },
        });
        return { value: of ? Math.round((kept / of) * 1000) / 10 : null, kept, of, apart: 0 };
      }
      const [of = 0] = await base.counts(tx, ALL, { model: c.model, of: [[]], asker: { day } });
      const { total, apart } = await base.summary(tx, ALL, {
        model: c.model,
        where,
        measure: { of: c.of, ...(c.field && { field: c.field }) },
        asker: { day },
      });
      const value = total.value === null ? (c.of === 'sum' ? 0 : null) : round(Number(total.value));
      return { value, kept: total.count, of, apart };
    });
  }

  /** The same, for a table or a field that may be gone since: then nothing is known any more. */
  const figureIf = (tx: Scoped, c: Count, start: string, day: string): Promise<Figure | null> =>
    figure(tx, c, start, day).catch((error: unknown) => {
      if (error instanceof KeteError) return null;
      throw error;
    });

  /** The records behind a figure, as far as this access sees them. */
  async function records(
    tx: Scoped,
    access: Access,
    c: Count,
    start: string,
    day: string,
  ): Promise<Omit<Counted, 'figure'>> {
    const { records: entries, next } = await base.list(tx, access, {
      model: c.model,
      limit: LOOKED,
    });
    const where = [...looked(c, start), ...c.good];
    const met = await base.which(tx, access, {
      model: c.model,
      ids: entries.map((e) => e.id),
      of: where,
      asker: { day },
    });
    const kept: Entry[] = [];
    const left: Left[] = [];
    for (const record of entries) {
      const missed = (met.get(record.id) ?? []).indexOf(false);
      if (missed < 0) kept.push(record);
      else left.push({ record, because: where[missed]! });
    }
    return { kept, left, more: !!next };
  }
  return { figure, figureIf, records };
}
export type Counting = ReturnType<typeof createCounting>;
