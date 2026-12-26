import type { Role } from './companies.ts';

/** `manage`: shape the company and its agents. `work`: talk, decide, bring a message in. */
export const ACCESS_NAMES = {
  manage: ['admin'],
  work: ['admin', 'member'],
} satisfies Record<string, Role[]> as Record<'manage' | 'work', Role[]>;
export type Allowed = keyof typeof ACCESS_NAMES;
