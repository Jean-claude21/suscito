import { read } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  id,
  inCompany,
  json,
  may,
  me,
  type Services,
} from '../../platform/http.ts';
import { Back, goBack } from './back.ts';
import { KINDS, past } from './past.ts';

const Asked = z.object({
  kind: z.enum(KINDS).default('all'),
  at: z.iso.datetime({ precision: 6 }).optional(),
  id: z.uuid().optional(),
});

/** What happened here, the versions of a record, and going back. */
export function historyRoutes(co: App, { db, engine, hub }: Services) {
  const { base } = engine;
  const here = inCompany(db);
  co.get('/history', async (c) => {
    const { kind, at, id: last } = read(Asked, c.req.query());
    const who = { me: c.get('account').id, access: access(c), manages: allowed(c, 'manage') };
    return c.json(
      await here(c, (tx) =>
        past(tx, engine, who, { kind, ...(at && last && { before: { at, id: last } }) }),
      ),
    );
  });
  co.post('/history/back', may('manage'), async (c) => {
    const given = read(Back, await json(c));
    const done = await here(c, (tx) => goBack(tx, engine, access(c), me(c), given));
    if (given.seen !== undefined && given.ask) hub.tell(`company:${c.get('company')}`, 'work');
    return c.json(done);
  });
  co.get('/records/:id/versions', async (c) =>
    c.json(await here(c, (tx) => base.versions(tx, access(c), id(c)))),
  );
  co.post('/records/:id/restore', async (c) => {
    const { version, expect } = read(
      z.object({ version: z.string().max(60), expect: z.number().int().optional() }),
      await json(c),
    );
    return c.json(
      await here(c, (tx) => base.restore(tx, access(c), me(c), { record: id(c), version, expect })),
    );
  });
}
