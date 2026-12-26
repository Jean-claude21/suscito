import { type Database, inSpace, inSystem, KeteError } from '@kete/core';
import { type ToolAnswer, toolError } from '@kete/work';
import type { Context } from 'hono';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';

const Message = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).default({}),
});
const Call = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).default({}),
});
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

/**
 * The MCP server an agent works through. A token opens one run, in one space, and closes with it. It
 * is checked again at every call: nothing is remembered between two.
 */
export function createDoor(
  db: Database,
  { work, tools }: Engine,
  /** A tool is called: who watches this case sees it at once. */
  onStep: (space: string, id: string, tool: string) => void = () => {},
) {
  return async (c: Context): Promise<Response> => {
    const token = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1];
    if (!token) throw new KeteError('unauthenticated', 401);
    const read = Message.safeParse(await c.req.json().catch(() => null));
    if (!read.success)
      return c.json(
        { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'bad request' } },
        400,
      );
    const { id, method, params } = read.data;
    if (id === undefined) return c.body(null, 202);
    const reply = (result: unknown) => c.json({ jsonrpc: '2.0', id, result });
    const { run, space } = await inSystem(db, (tx) => work.byToken(tx, token)).catch((error) => {
      // Work taken back while the agent was on it: a tool says stop, the rest is closed.
      if (method === 'tools/call' && error instanceof KeteError) return { run: null, space: '' };
      throw error;
    });

    switch (method) {
      case 'initialize': {
        const asked = String(params.protocolVersion);
        return reply({
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'suscito', version: '0.1.0' },
        });
      }
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({
          tools: await inSpace(db, space, async (tx) => tools.list(await work.current(tx, run!))),
        });
      case 'tools/call': {
        const call = Call.parse(params);
        const given: ToolAnswer = await (
          run
            ? inSpace(db, space, async (tx) => {
                const now = await work.current(tx, run);
                onStep(space, now.run.case, call.name);
                return tools.call(tx, now, call.name, call.arguments);
              })
            : Promise.reject(new KeteError('run_over', 410))
        ).catch((error: unknown) => {
          const told = toolError(error);
          if (told) return told;
          throw error;
        });
        const answer = given.after ? await given.after() : given;
        return reply({
          content: [
            { type: 'text', text: answer.text },
            ...(answer.images ?? []).map((i) => ({
              type: 'image',
              data: i.data,
              mimeType: i.type,
            })),
          ],
          ...(answer.refused ? { isError: true } : {}),
        });
      }
      default:
        return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'unknown method' } });
    }
  };
}
