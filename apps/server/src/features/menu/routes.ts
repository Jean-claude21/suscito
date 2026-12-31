import { read } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  inCompany,
  type Services,
} from '../../platform/http.ts';
import { appsOpenTo } from '../apps/index.ts';
import { KINDS, pinsOf, setPin } from './pins.ts';

const Pinned = z.object({ kind: z.enum(KINDS), id: z.uuid() });

/** What the menu shows that no other address says: applications by their open pages, and pins. */
export function menuRoutes(co: App, { db, engine, hub }: Services) {
  const here = inCompany(db);
  co.get('/menu', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        apps: await appsOpenTo(tx, engine, access(c), allowed(c, 'manage')),
        ...(await pinsOf(tx, engine, c.get('account').id, access(c))),
      })),
    ),
  );
  const set = async (c: Asked, on: boolean) => {
    const pin = read(Pinned, c.req.param());
    const who = c.get('account').id;
    await here(c, (tx) => setPin(tx, engine, who, access(c), pin, on));
    // Their other screens.
    hub.tell(`person:${who}`, 'menu');
    return c.body(null, 204);
  };
  co.put('/menu/pins/:kind/:id', (c) => set(c, true));
  co.delete('/menu/pins/:kind/:id', (c) => set(c, false));
}
