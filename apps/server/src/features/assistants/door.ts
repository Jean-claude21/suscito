import { KeteError } from '@kete/core';
import type { Context } from 'hono';
import type { Services } from '../../platform/http.ts';
import { bearer, serveMcp } from '../../platform/mcp.ts';
import { PREFIX } from './assistants.ts';
import { createAssistantTools, INSTRUCTIONS } from './tools.ts';

/** Someone who is not at work for an agent: an assistant, or a program that does not know the way yet. */
export const isAssistant = (c: Context) => bearer(c)?.startsWith(PREFIX) ?? true;

const MINUTE = 60_000;
const MOST = 240;

/** The same address as the agents: whoever comes without a key is told where to ask for one. */
export function createAssistantDoor(services: Services) {
  const { db, engine, assistants, publicUrl } = services;
  const tools = createAssistantTools(db, engine, services);
  const came = new Map<string, { n: number; until: number }>();
  const slow = (id: string) => {
    const now = Date.now();
    if (came.size > 5000) for (const [k, t] of came) if (t.until < now) came.delete(k);
    const t = came.get(id);
    if (!t || t.until < now) came.set(id, { n: 1, until: now + MINUTE });
    else if (++t.n > MOST) throw new KeteError('too_many_tries', 429);
  };
  return async (c: Context): Promise<Response> => {
    const token = bearer(c);
    const who = token ? await assistants.byToken(token).catch(closed) : null;
    if (!who) {
      c.header(
        'www-authenticate',
        `Bearer resource_metadata="${publicUrl}/.well-known/oauth-protected-resource/mcp"${token ? ', error="invalid_token"' : ''}`,
      );
      return c.json({ error: { code: 'unauthenticated' } }, 401);
    }
    slow(who.id);
    return serveMcp(c, () =>
      Promise.resolve({
        instructions: INSTRUCTIONS,
        list: () => Promise.resolve(tools.list(who)),
        call: (name, given) => tools.call(who, name, given),
      }),
    );
  };
}
const closed = (error: unknown) => {
  if (error instanceof KeteError && error.status === 401) return null;
  throw error;
};
