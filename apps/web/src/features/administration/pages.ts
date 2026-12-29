import type { IconName } from '@kete/ui';
import type { Key } from '../../i18n/index.ts';

/** What whoever manages sets, page by page. */
export const ADMIN_PAGES = [
  ['members', 'users', 'people'],
  ['rights', 'lock', 'rights'],
  ['agents', 'chart', 'agents_work'],
  ['tables', 'table', 'all_tables'],
  ['connections', 'plug', 'nav_connections'],
  ['journal', 'clock', 'journal'],
] as const satisfies (readonly [string, IconName, Key])[];
