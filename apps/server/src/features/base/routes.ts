import {
  access,
  type App,
  asked,
  id,
  inCompany,
  json,
  me,
  type Services,
} from '../../platform/http.ts';
import { inOutRoutes } from './in-out.ts';

export function baseRoutes(co: App, services: Services) {
  const { db, engine, hub } = services;
  const { base, work } = engine;
  const here = inCompany(db);
  co.get('/models', async (c) => c.json(await here(c, (tx) => base.models(tx, access(c)))));
  co.post('/models/:id/check', async (c) => {
    const shape = (await json(c)) as unknown as Parameters<typeof base.tryRules>[3];
    return c.json(await here(c, (tx) => base.tryRules(tx, access(c), id(c), shape)));
  });
  co.post('/records/list', async (c) => {
    const query = asked(c, await json(c)) as unknown as Parameters<typeof base.list>[2];
    return c.json(await here(c, (tx) => base.list(tx, access(c), query)));
  });
  co.post('/records/summary', async (c) => {
    const query = asked(c, await json(c)) as unknown as Parameters<typeof base.summary>[2];
    return c.json(await here(c, (tx) => base.summary(tx, access(c), query)));
  });
  co.post('/records/counts', async (c) => {
    const query = asked(c, await json(c)) as unknown as Parameters<typeof base.counts>[2];
    return c.json(await here(c, (tx) => base.counts(tx, access(c), query)));
  });
  co.get('/records/:id', async (c) =>
    c.json(await here(c, (tx) => base.get(tx, access(c), id(c)))),
  );
  /** What is asked about it, and what is to come of it. */
  co.get('/records/:id/next', async (c) =>
    c.json(
      await here(c, async (tx) => {
        await base.get(tx, access(c), id(c));
        return work.around(tx, id(c));
      }),
    ),
  );
  co.get('/records/:id/linked', async (c) =>
    c.json(await here(c, (tx) => base.linked(tx, access(c), id(c)))),
  );
  /** The talk held on a record, once someone began it. */
  co.get('/records/:id/talk', async (c) =>
    c.json(
      await here(c, async (tx) => {
        await base.get(tx, access(c), id(c));
        return { talk: await work.talkOn(tx, id(c)) };
      }),
    ),
  );
  co.get('/blocks', async (c) => c.json(await here(c, (tx) => base.blocks(tx))));
  co.post('/blocks', async (c) => {
    const block = (await json(c)) as unknown as Parameters<typeof base.keepBlock>[2];
    const kept = await here(c, (tx) => base.keepBlock(tx, access(c), block));
    hub.tell(`company:${c.get('company')}`, 'base');
    return c.json(kept, 201);
  });
  co.delete('/blocks/:id', async (c) => {
    await here(c, (tx) => base.dropBlock(tx, access(c), id(c)));
    hub.tell(`company:${c.get('company')}`, 'base');
    return c.body(null, 204);
  });
  co.get('/search', async (c) =>
    c.json(await here(c, (tx) => base.search(tx, access(c), c.req.query('q') ?? ''))),
  );
  co.post('/changes', async (c) => {
    const { ops, reason, once } = (await json(c)) as unknown as Parameters<typeof base.write>[2];
    return c.json(
      await here(c, (tx) =>
        base.write(tx, access(c), {
          actor: me(c),
          via: 'app',
          ops,
          ...(reason ? { reason } : {}),
          ...(once ? { once } : {}),
        }),
      ),
    );
  });
  co.get('/changes', async (c) => {
    const { record, before } = c.req.query();
    return c.json(
      await here(c, (tx) =>
        base.history(tx, access(c), {
          ...(record ? { record } : {}),
          ...(before ? { before } : {}),
        }),
      ),
    );
  });
  co.post('/changes/:id/undo', async (c) =>
    c.json(await here(c, (tx) => base.undo(tx, access(c), id(c), me(c)))),
  );
  inOutRoutes(co, services);
}
