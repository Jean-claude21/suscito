// One thing that must hold of a record. Read the same by a list, a rule and a sum.
import { z } from 'zod';

export const Condition = z.object({
  field: z.string().max(40),
  /** `from` and `until` take their bound in, `over` and `under` leave it out. */
  is: z.enum([
    'equal',
    'not',
    'contains',
    'over',
    'under',
    'from',
    'until',
    'any',
    'empty',
    'filled',
  ]),
  value: z
    .union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(500)).max(100)])
    .optional(),
  /** Another field of the same kind, compared instead of a value: an end `from` its start. */
  than: z.string().max(40).optional(),
});
export type Condition = z.infer<typeof Condition>;
