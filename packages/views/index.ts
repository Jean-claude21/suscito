import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  type Aim,
  AIMS,
  everyRecord,
  fits,
  missingFor,
  onBoard,
  quickOf,
  SHAPE_OF,
  shaped,
  stepOf,
  type Usual,
} from './fits.ts';
export { Page, type PageInput, Quick } from './page.ts';
export { MOST_TASKS, Task, type TaskInput } from './task.ts';
export { SHAPES, type Shape, usable, View, type ViewInput } from './view.ts';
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
