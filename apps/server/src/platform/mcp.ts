import { type ToolAnswer, type Tool, toolError } from '@kete/work';
import type { Context } from 'hono';
import { z } from 'zod';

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

export const bearer = (c: Context) =>
  /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1];

/** What one caller finds behind the door: their tools, and nothing kept between two calls. */
export interface Served {
  list(): Promise<Tool[]>;
  call(name: string, given: Record<string, unknown>): Promise<ToolAnswer>;
  /** What the program that calls must know to use them well. */
  instructions?: string;
}

/** Answers one message of the protocol. `open` finds who calls: it throws when nobody is let in. */
export async function serveMcp(
  c: Context,
  open: (method: string) => Promise<Served>,
): Promise<Response> {
  const read = Message.safeParse(await c.req.json().catch(() => null));
  if (!read.success)
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'bad request' } },
      400,
    );
  const { id, method, params } = read.data;
  if (id === undefined) return c.body(null, 202);
  const reply = (result: unknown) => c.json({ jsonrpc: '2.0', id, result });
  const wrong = (code: number, message: string) =>
    c.json({ jsonrpc: '2.0', id, error: { code, message } });
  const served = await open(method);
  switch (method) {
    case 'initialize': {
      const asked = String(params.protocolVersion);
      return reply({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'suscito', version: '0.1.0' },
        ...(served.instructions && { instructions: served.instructions }),
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: await served.list() });
    case 'tools/call': {
      const call = Call.safeParse(params);
      if (!call.success) return wrong(-32602, 'bad params');
      const given = await served
        .call(call.data.name, call.data.arguments)
        .catch((error: unknown) => {
          const told = toolError(error);
          if (told) return told;
          throw error;
        });
      const answer = given.after ? await given.after() : given;
      return reply({
        content: [
          { type: 'text', text: answer.text },
          ...(answer.images ?? []).map((i) => ({ type: 'image', data: i.data, mimeType: i.type })),
        ],
        ...(answer.refused ? { isError: true } : {}),
      });
    }
    default:
      return wrong(-32601, 'unknown method');
  }
}
