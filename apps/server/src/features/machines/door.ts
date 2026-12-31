import { afterCommit, type Database, inSpace, inSystem, KeteError } from '@kete/core';
import type { Current } from '@kete/work';
import type { Context } from 'hono';
import type { Engine } from '../../engine.ts';
import { createParts, READ_MORE } from './parts.ts';
import { bearer, serveMcp } from '../../platform/mcp.ts';

/**
 * The MCP server an agent works through. A token opens one run, in one space, and closes with it. It
 * is checked again at every call. Between two, only the rest of a long answer is held.
 */
export function createDoor(
  db: Database,
  { work, tools }: Engine,
  /** A tool is called: who watches this case sees it at once. */
  onStep: (space: string, id: string, tool: string) => void,
  /** What it read sent its work to one person alone. */
  onAside: (space: string, now: Current) => void,
) {
  const held = createParts();
  return (c: Context): Promise<Response> => {
    const token = bearer(c);
    if (!token) throw new KeteError('unauthenticated', 401);
    return serveMcp(c, async (method) => {
      const { run, space } = await inSystem(db, (tx) => work.byToken(tx, token)).catch((error) => {
        // Work taken back while the agent was on it: a tool says stop, the rest is closed.
        if (method === 'tools/call' && error instanceof KeteError) return { run: null, space: '' };
        throw error;
      });
      return {
        list: () =>
          inSpace(db, space, async (tx) => [
            ...(await tools.list(await work.current(tx, run!))),
            READ_MORE,
          ]),
        call: (name, given) =>
          run
            ? inSpace(db, space, async (tx) => {
                const now = await work.current(tx, run);
                const { case: before } = now.run;
                onStep(space, before, name);
                if (name === READ_MORE.name) return held.more(run, given);
                const done = await tools.call(tx, now, name, given);
                if (now.run.case !== before) afterCommit(tx, () => onAside(space, now));
                return held.cut(run, done);
              })
            : Promise.reject(new KeteError('run_over', 410)),
      };
    });
  };
}
