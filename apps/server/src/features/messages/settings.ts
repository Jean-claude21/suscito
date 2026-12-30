// What was chosen for one address: what its reader may do of a message, and what it never reads.
import { z } from 'zod';

const NAME = /^(@?[^\s<>@,;]+\.[^\s<>@,;]+|[^\s<>@,;]+@[^\s<>@,;]+)$/;

export const Settings = z.object({
  rules: z
    .object({
      /** Write in the base what the message tells. */
      sort: z.enum(['alone', 'ask']).default('alone'),
      draft: z.enum(['alone', 'never']).default('alone'),
      known: z.enum(['ask', 'alone', 'never']).default('ask'),
      /** Nobody writes to a stranger before someone read it. */
      fresh: z.enum(['ask', 'never']).default('ask'),
    })
    .prefault({}),
  /** Set aside as soon as they come. */
  aside: z
    .object({ ad: z.boolean().default(true), automatic: z.boolean().default(true) })
    .prefault({}),
  /** Addresses, or domains. */
  never: z.array(z.string().trim().toLowerCase().max(254).regex(NAME)).max(100).default([]),
});
export type Settings = z.output<typeof Settings>;
