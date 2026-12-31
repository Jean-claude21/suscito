import { type App, id, inCompany, may, me, type Services } from '../../platform/http.ts';

/** How far an agent goes without asking, in one attribution. */
export function trustRoutes(co: App, { db, engine, hub }: Services) {
  const { work } = engine;
  const here = inCompany(db);
  co.get('/attributions/:id/trust', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        trust: (await work.trusts(tx, id(c)))[0] ?? null,
        /** What a person is asked about it. */
        waits:
          (await work.requests(tx, { state: 'open' })).find(
            (r) => r.kind === 'trust' && r.body.attribution === id(c),
          )?.id ?? null,
      })),
    ),
  );
  co.delete('/attributions/:id/trust', may('manage'), async (c) => {
    await here(c, (tx) => work.askAgain(tx, id(c), me(c)));
    hub.tell(`company:${c.get('company')}`, 'work');
    return c.body(null, 204);
  });
}
