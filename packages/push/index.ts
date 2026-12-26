import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export { createPush, type Device, type Notice, type Push, type PushOptions } from './devices.ts';
export { keysFrom, type PushKeys } from './keys.ts';

export const PUSH_MIGRATIONS: MigrationSource = {
  scope: 'push',
  dir: join(import.meta.dirname, 'migrations'),
};
