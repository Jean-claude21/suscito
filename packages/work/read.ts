import { KeteError } from '@kete/core';
import type { z } from 'zod';

/** What was given, checked; refused with what is wrong, so whoever gave it can correct it. */
export function read<S extends z.ZodType>(of: S, raw: unknown): z.output<S> {
  const done = of.safeParse(raw);
  if (done.success) return done.data;
  throw new KeteError('bad_request', 400, {
    issues: done.error.issues.slice(0, 10).map((i) => ({ at: i.path.join('.'), what: i.message })),
  });
}

/**
 * Lines that hold a definition, as this version knows it: one written before a setting existed has its
 * usual value. One that no longer fits is given as it is, to be read and corrected.
 */
export const known = <S extends z.ZodType, R extends { definition: z.output<S> }>(
  of: S,
  rows: R[],
): R[] =>
  rows.map((row) => ({ ...row, definition: of.safeParse(row.definition).data ?? row.definition }));

/** The first words of a message, to call a conversation by them: how they are laid out is no part of it. */
export const calledBy = (text: string) =>
  text
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/(\*\*|~~|`)/g, '')
    .replace(/(^|\s)\*(\S[^*]*)\*/g, '$1$2')
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
