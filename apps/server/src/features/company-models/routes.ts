import { KeteError } from '@kete/core';
import { read } from '@kete/work';
import { z } from 'zod';
import { type App, inCompany, json, may, type Services } from '../../platform/http.ts';
import { installModel } from './install.ts';
import { planOf, Said, told } from './plan.ts';
import { readyModel, readyModels } from './ready/index.ts';
import { close, example, removeExample, seen, startOf } from './starts.ts';

/** Starting from the shape of a company: chosen, read whole, then installed. */
export function companyModelRoutes(co: App, { db, engine, hub, mailIn }: Services) {
  const here = inCompany(db);
  co.get('/company-models', may('manage'), (c) =>
    c.json(readyModels(c.get('account').locale)),
  );
  co.post('/company-models/:key/look', may('manage'), async (c) => {
    const model = readyModel(c.req.param('key'), c.get('account').locale);
    const said = read(Said, await json(c));
    return c.json(await here(c, async (tx) => told(model, await planOf(tx, engine, model, said))));
  });
  co.post('/company-models/:key', may('manage'), async (c) => {
    const key = c.req.param('key');
    const by = c.get('account');
    const model = readyModel(key, by.locale);
    const { sample, ...said } = read(Said.extend({ sample: z.boolean() }), await json(c));
    await here(c, (tx) => installModel(tx, engine, key, model, said, { by, sample }));
    for (const what of ['menu', 'work', 'goals', 'history'] as const)
      hub.tell(`company:${c.get('company')}`, what);
    return c.body(null, 201);
  });

  /** What there is to do on the first days. */
  co.get('/start', may('manage'), async (c) =>
    c.json(await here(c, (tx) => startOf(tx, { mail: !!mailIn }))),
  );
  co.post('/start/seen', may('manage'), async (c) => {
    const { key } = read(z.object({ key: z.string().max(40) }), await json(c));
    await here(c, (tx) => seen(tx, key));
    return c.body(null, 204);
  });
  co.delete('/start', may('manage'), async (c) => {
    await here(c, close);
    return c.body(null, 204);
  });
  co.get('/start/example', may('manage'), async (c) =>
    c.json(await here(c, (tx) => example(tx, engine))),
  );
  co.delete('/start/example', may('manage'), async (c) => {
    const { id, state } = await here(c, (tx) => removeExample(tx, engine, c.get('account').id));
    if (state !== 'applied') throw new KeteError('bad_request');
    return c.json({ change: id });
  });
}
