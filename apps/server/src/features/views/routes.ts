import { read } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  inCompany,
  json,
  may,
  type Services,
} from '../../platform/http.ts';

import { hangView } from '../apps/index.ts';
import { Looked, looksOf, setLook } from './looks.ts';
import { openBoards } from './open.ts';

const Kept = z.object({
  id: z.uuid().optional(),
  private: z.boolean().default(false),
  /** The version read before writing. */
  expect: z.number().int().positive().optional(),
});
const SavedView = Kept.extend({
  view: z.record(z.string(), z.unknown()),
  /** The page it was made on: it stays there. */
  on: z.object({ app: z.uuid(), page: z.uuid() }).optional(),
});
const SavedBoard = Kept.extend({
  board: z.record(z.string(), z.unknown()),
  about: z
    .templateLiteral([z.literal('team'), ':', z.uuid()])
    .nullable()
    .default(null),
});
/** What was not given is left out, never undefined. */
const given = <T extends { id?: string | undefined; expect?: number | undefined }>({
  id,
  expect,
  ...rest
}: T) => ({ ...rest, ...(id ? { id } : {}), ...(expect ? { expect } : {}) });

/** Views and boards. Whoever works makes theirs; everyone's is changed by its author or who manages. */
export function viewRoutes(co: App, { db, engine, hub }: Services) {
  const { views } = engine;
  const here = inCompany(db);
  const by = (c: Asked) => ({ id: c.get('account').id, manage: allowed(c, 'manage') });

  co.get('/views', async (c) => c.json(await here(c, (tx) => views.list(tx, access(c)))));
  co.post('/views', may('work'), async (c) => {
    const { view, on, ...kept } = given(read(SavedView, await json(c)));
    return c.json(
      await here(c, async (tx) => {
        const saved = await views.save(tx, access(c), by(c), { ...kept, view: view as never });
        if (on) await hangView(tx, on.app, on.page, saved.id);
        return saved;
      }),
    );
  });
  co.post('/views/arrange', may('work'), async (c) => {
    const { ids } = read(z.object({ ids: z.array(z.uuid()).max(200) }), await json(c));
    await here(c, (tx) => views.arrange(tx, by(c), ids));
    return c.body(null, 204);
  });
  co.delete('/views/:id', may('work'), async (c) => {
    await here(c, (tx) => views.remove(tx, by(c), id(c)));
    return c.body(null, 204);
  });

  /** Theirs alone, whatever their role: it writes nothing anybody else reads. */
  co.get('/looks', async (c) => c.json(await here(c, (tx) => looksOf(tx, c.get('account').id))));
  co.put('/looks', async (c) => {
    const looked = read(Looked, await json(c));
    const who = c.get('account').id;
    await here(c, (tx) => setLook(tx, who, looked));
    hub.tell(`person:${who}`, 'looks');
    return c.body(null, 204);
  });

  co.get('/boards', async (c) => c.json(await here(c, (tx) => openBoards(tx, views, access(c)))));
  co.post('/boards', may('work'), async (c) => {
    const { board, ...kept } = given(read(SavedBoard, await json(c)));
    return c.json(
      await here(c, (tx) => views.saveBoard(tx, by(c), { ...kept, board: board as never })),
    );
  });
  co.delete('/boards/:id', may('work'), async (c) => {
    await here(c, (tx) => views.removeBoard(tx, by(c), id(c)));
    return c.body(null, 204);
  });
}
