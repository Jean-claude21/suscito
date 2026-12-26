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
