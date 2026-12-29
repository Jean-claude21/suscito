import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  backFor,
  type Connection,
  type Connections,
  createConnections,
  rightOn,
  type ToolHolder,
  type ToolMode,
  type ToolRight,
  type ToolUse,
} from './connections.ts';
export { checkAddress, isPublic, publicFetch, type Reach } from './net.ts';
export { createRemote, type Remote, type RemoteAnswer, type RemoteTool } from './remote.ts';
export { createSeal, type Seal } from './seal.ts';

export const TOOLS_MIGRATIONS: MigrationSource = {
  scope: 'tools',
  dir: join(import.meta.dirname, 'migrations'),
};
