import { read } from '@kete/work';
import type { Hono } from 'hono';
import { z } from 'zod';
import { type Env, id, inCompany, json, may, type Services } from '../../platform/http.ts';

/** What one asked an agent to bring, and when. Only one's own: nobody else sees it. */
export function briefingRoutes(co: Hono<Env>, { db, engine: { work } }: Services) {
  const here = inCompany(db);
  co.get('/briefings', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const briefings = await work.briefings(tx, { person: c.get('account').id });
        const last = await work.lastBriefings(
          tx,
          briefings.map((b) => b.talk),
        );
        return briefings.map((b) => ({ ...b, last: last.filter((m) => m.case === b.talk) }));
      }),
    ),
  );
  co.put('/briefings/:id', may('work'), async (c) => {
    const definition = await json(c);
    const of = { person: c.get('account').id, agent: id(c) };
    return c.json(await here(c, (tx) => work.setBriefing(tx, { ...of, definition })));
  });
  co.delete('/briefings/:id', may('work'), async (c) => {
    const of = { person: c.get('account').id, agent: id(c) };
    await here(c, (tx) => work.removeBriefings(tx, of));
    return c.body(null, 204);
  });
  co.post('/briefings/:id/now', may('work'), async (c) => {
    const of = { person: c.get('account').id, agent: id(c) };
    await here(c, (tx) => work.lookNow(tx, of));
    return c.body(null, 202);
  });
  co.post('/cases/:id/judge', async (c) => {
    const { message, useful } = read(
      z.object({ message: z.uuid(), useful: z.boolean().nullable() }),
      await json(c),
    );
    await here(c, (tx) => work.judge(tx, id(c), message, useful));
    return c.body(null, 204);
  });
}
