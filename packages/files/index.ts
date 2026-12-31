import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  createFiles,
  FILE_SIZE,
  type FilePlace,
  type Files,
  type FilesOptions,
  type PlacedFile,
  type StoredFile,
} from './files.ts';
export { asText, FILE_GROUPS, type FileGroup, isShown, typeOf } from './kind.ts';
export { diskStore, type FileStore } from './store.ts';
export { textOf } from './text.ts';
export { type Entry, isAside, isProgram, unpack } from './unpack.ts';

export const FILES_MIGRATIONS: MigrationSource = {
  scope: 'files',
  dir: join(import.meta.dirname, 'migrations'),
};
