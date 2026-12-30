import { read } from '@kete/work';
import { z } from 'zod';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';
import { alone, asIs, install, look } from './install.ts';
import { pack, Picked } from './pack.ts';
import { ready, readyApps } from './ready/index.ts';
import { Change, changeApp, setGone, wholeApp } from './pages.ts';
import { installed, removeApp } from './remove.ts';
import { readApp } from './shape.ts';
import { KeteError } from '@kete/core';

const Given = z.object({
  file: z.unknown(),
  reused: z.record(z.uuid(), z.uuid()).default({}),
  /** Of the file, those one does without, and how one calls it here. */
  without: z.array(z.uuid()).max(60).default([]),
  name: z.string().trim().min(1).max(60).optional(),
  open: z.boolean().default(true),
});
/** The same file, as one read it and corrected it. */
const corrected = ({ file, without, name }: z.infer<typeof Given>) => {
  const app = readApp(file);
  const pages = app.pages.filter((p) => !without.includes(p.id));
  if (!pages.length && app.pages.length) throw new KeteError('last_page', 409);
  return { ...app, pages, ...(name && { name }) };
};

/** Applications: pages, tables and the agents who keep them; made, changed, and taken elsewhere. */
export function appRoutes(co: App, { db, engine, hub }: Services) {
  const here = inCompany(db);
  const changed = (company: string) => hub.tell(`company:${company}`, 'work');
  /** A menu is what everyone has before their eyes. */
  const told = (company: string) => hub.tell(`company:${company}`, 'menu');
  co.get('/apps', may('manage'), async (c) =>
    c.json({
      installed: await here(c, installed),
      ready: readyApps(c.get('account').locale).map(({ key, file }) => ({
        key,
        name: file.name,
        about: file.about,
        icon: file.icon,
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
    const given = read(Given, await json(c));
    const { reused, open } = given;
    const by = c.get('account');
    const made = await here(c, (tx) => install(tx, engine, corrected(given), { reused, by, open }));
    changed(c.get('company'));
    return c.json({ id: made.id }, 201);
  });
  co.get('/apps/:id', may('manage'), async (c) =>
    c.json(await here(c, (tx) => wholeApp(tx, engine, id(c)))),
  );
  co.post('/apps/:id/change', may('manage'), async (c) => {
    const change = read(Change, await json(c));
    const by = c.get('account');
    const done = await here(c, (tx) => changeApp(tx, engine, id(c), change, by));
    told(c.get('company'));
    return c.json(done);
  });
  /** Only its pages: the way back is one call. */
  co.post('/apps/:id/gone', may('manage'), async (c) => {
    const { gone } = read(z.object({ gone: z.boolean() }), await json(c));
    await here(c, (tx) => setGone(tx, id(c), gone));
    told(c.get('company'));
    return c.body(null, 204);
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
