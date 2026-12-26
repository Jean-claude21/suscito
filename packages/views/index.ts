import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export { fits, SHAPES, type Shape, usable, View, type ViewInput } from './view.ts';
export {
  Board,
  type BoardInput,
  createViews,
  type KeptBoard,
  type KeptView,
  type Tile,
  type Views,
  type ViewsOptions,
  type Who,
} from './views.ts';

export const VIEWS_MIGRATIONS: MigrationSource = {
  scope: 'views',
  dir: join(import.meta.dirname, 'migrations'),
};
