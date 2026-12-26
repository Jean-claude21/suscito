import { KeteError } from '@kete/core';
import { type App, json, may, type Services } from '../../platform/http.ts';
import { Incoming, receive } from './receive.ts';

export function messageRoutes(co: App, { db, engine }: Services) {
  /** A message written or pasted here enters by the same way as one from outside. */
  co.post('/messages', may('work'), async (c) => {
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(db, engine, c.get('company'), read.data) }, 201);
  });
}

/** The address of a company, that any tool can call. */
export function doorRoutes(app: App, { db, engine, companies }: Services) {
  app.post('/in/:token', async (c) => {
    const company = await companies.byDoor(c.req.param('token'));
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(db, engine, company, read.data) }, 202);
  });
}
