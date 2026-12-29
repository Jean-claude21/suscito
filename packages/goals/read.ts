import { KeteError } from '@kete/core';
import type { z } from 'zod';

/** Reads what was given, or says what is wrong in it. */
export const check = <S extends z.ZodType>(of: S, raw: unknown): z.output<S> => {
  const done = of.safeParse(raw);
  if (done.success) return done.data;
  throw new KeteError('bad_request', 400, {
    issues: done.error.issues.slice(0, 10).map((i) => ({ at: i.path.join('.'), what: i.message })),
  });
};
