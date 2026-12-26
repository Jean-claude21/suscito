import { join } from 'node:path';
import { BASE_MIGRATIONS } from '@kete/base';
import { CORE_MIGRATIONS } from '@kete/core';
import { FILES_MIGRATIONS } from '@kete/files';
import { VIEWS_MIGRATIONS } from '@kete/views';
import { WORK_MIGRATIONS } from '@kete/work';

/** Every table of the application, in the order they rest on one another. */
export const MIGRATIONS = [
  CORE_MIGRATIONS,
  BASE_MIGRATIONS,
  WORK_MIGRATIONS,
  FILES_MIGRATIONS,
  { scope: 'app', dir: join(import.meta.dirname, '../migrations') },
  VIEWS_MIGRATIONS,
];
