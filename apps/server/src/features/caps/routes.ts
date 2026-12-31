import { inSpace, type Scoped } from '@kete/core';
import { type App, type Asked, json, may, type Services } from '../../platform/http.ts';

/** How much the agents may be called in a month, and how much they were. */
export function capRoutes(co: App, { db, engine, hub }: Services) {
  const { work } = engine;
  // How many wait is the same for all, whatever each may open.
  const here = <T>(c: Asked, job: (tx: Scoped) => Promise<T>) => inSpace(db, c.get('company'), job);
  co.get('/caps', async (c) => c.json(await here(c, (tx) => work.caps(tx, c.req.query()))));
  co.put('/caps', may('manage'), async (c) => {
    const given = await json(c);
    const now = await here(c, async (tx) => {
      await work.saveCaps(tx, given);
      return work.caps(tx);
    });
    hub.tell(`company:${c.get('company')}`, 'work');
    return c.json(now);
  });
}
