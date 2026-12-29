import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  Count,
  type Goal,
  GoalDefinition,
  type Hand,
  HOW,
  type PartOf,
  PARTS,
  Place,
  type Point,
  type Word,
} from './goal.ts';
export type { Counted, Left } from './counting.ts';
export { createGoals, type Goals, type GoalsOptions, MOST, type Shown } from './goals.ts';
export { type How, type Standing, standing } from './standing.ts';

export const GOALS_MIGRATIONS: MigrationSource = {
  scope: 'goals',
  dir: join(import.meta.dirname, 'migrations'),
};
