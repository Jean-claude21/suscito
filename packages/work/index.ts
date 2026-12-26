import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export { AgentDefinition, Attribution, type FactRef, type Right, rightOf } from './domain.ts';
export {
  createTools,
  read,
  type Tool,
  type ToolAnswer,
  toolError,
  type ToolExtras,
  type Tools,
} from './tools.ts';
export {
  type Action,
  type ActionKind,
  type ActionState,
  type Agent,
  type Ask,
  type Case,
  createWork,
  type Current,
  type Fact,
  type HeldAttribution,
  LEASE_MINUTES,
  type Message,
  type RequestKind,
  type Run,
  type RunState,
  type Signal,
  type Work,
  type WorkOptions,
} from './work.ts';

export const WORK_MIGRATIONS: MigrationSource = {
  scope: 'work',
  dir: join(import.meta.dirname, 'migrations'),
};
