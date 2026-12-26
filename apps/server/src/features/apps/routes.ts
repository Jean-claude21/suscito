import { read } from '@kete/work';
import { z } from 'zod';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';
import { alone, asIs, install, look } from './install.ts';
import { pack, Picked } from './pack.ts';
import { ready, readyApps } from './ready/index.ts';
import { installed, removeApp } from './remove.ts';
import { readApp } from './shape.ts';
import { KeteError } from '@kete/core';

const Given = z.object({
  file: z.unknown(),
  reused: z.record(z.uuid(), z.uuid()).default({}),
});

/** Applications: models, views, boards, and the agents who keep them, taken from one company to another. */
export function appRoutes(co: App, { db, engine, hub }: Services) {
  const here = inCompany(db);
  const changed = (company: string) => hub.tell(`company:${company}`, 'work');
  co.get('/apps', may('manage'), async (c) =>
    c.json({
      installed: await here(c, installed),
      ready: readyApps(c.get('account').locale).map(({ key, file }) => ({
        key,
        name: file.name,
        about: file.about,
      })),
    }),
  );
  co.get('/apps/ready/:key', may('manage'), (c) =>
    c.json(ready(c.req.param('key'), c.get('account').locale)),
  );
  co.post('/apps/pack', may('manage'), async (c) => {
    const picked = read(Picked, await json(c));
    const file = await here(c, (tx) => pack(tx, engine, picked));
    return c.json({ file, look: asIs(file) });
  });
  co.post('/apps/look', may('manage'), async (c) => {
    const { file, reused } = read(Given, await json(c));
    return c.json(await here(c, (tx) => look(tx, engine, readApp(file), reused)));
  });
  co.post('/apps', may('manage'), async (c) => {
    const { file, reused } = read(Given, await json(c));
    const by = c.get('account');
    const made = await here(c, (tx) => install(tx, engine, readApp(file), { reused, by }));
    changed(c.get('company'));
    return c.json({ id: made }, 201);
  });
  co.get('/apps/:id/removal', may('manage'), async (c) =>
    c.json(await here(c, (tx) => removeApp(tx, engine, id(c), c.get('account').id, { dry: true }))),
  );
  co.delete('/apps/:id', may('manage'), async (c) => {
    const done = await here(c, (tx) =>
      removeApp(tx, engine, id(c), c.get('account').id, { dry: false }),
    );
    changed(c.get('company'));
    return c.json(done);
  });

  /** Fills an empty company with a first loop, ready to try. */
  co.post('/starter', may('manage'), async (c) => {
    const by = c.get('account');
    await here(c, async (tx) => {
      // Twice at the same moment makes one: the second waits, then finds it filled.
      await alone(tx);
      if ((await engine.work.attributions(tx)).length || (await engine.work.agents(tx)).length)
        throw new KeteError('not_empty', 409);
      await install(tx, engine, ready('first-loop', by.locale), { by });
    });
    changed(c.get('company'));
    return c.body(null, 201);
  });
}
