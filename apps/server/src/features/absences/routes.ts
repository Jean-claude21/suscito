import { inSpace, KeteError, type Scoped } from '@kete/core';
import { type App, type Asked, id, inCompany, json, type Services } from '../../platform/http.ts';

/** Who is away, who stands in for them, and what they find when they are back. */
export function absenceRoutes(co: App, { db, engine }: Services) {
  const { absences } = engine;
  const here = inCompany(db);
  /** Everyone says when they are away; who manages may say it for them. */
  const forWhom = async (c: Asked) => {
    const self = c.get('account').id;
    if (c.get('role') !== 'admin' && id(c) !== self) throw new KeteError('not_allowed', 403);
    if (id(c) !== self) {
      const { rowCount } = await here(c, (tx) =>
        tx.query('select 1 from members where company_id = kete_space() and account_id = $1', [
          id(c),
        ]),
      );
      if (!rowCount) throw new KeteError('not_found', 404);
    }
    return id(c);
  };
  co.get('/absence', async (c) =>
    c.json(await here(c, (tx) => absences.of(tx, c.get('account').id))),
  );
  co.post('/absence/read', async (c) => {
    await here(c, (tx) => absences.read(tx, c.get('account').id));
    return c.body(null, 204);
  });
  co.get('/absences', async (c) => c.json(await here(c, (tx) => absences.all(tx))));
  // As the company: what waits for someone may be of a talk that whoever manages does not see.
  const wide = <T>(c: Asked, job: (tx: Scoped) => Promise<T>) => inSpace(db, c.get('company'), job);
  co.put('/members/:id/absence', async (c) => {
    const who = await forWhom(c);
    const body = await json(c);
    await wide(c, (tx) => absences.set(tx, who, body));
    return c.body(null, 204);
  });
  co.delete('/members/:id/absence', async (c) => {
    const who = await forWhom(c);
    await wide(c, (tx) => absences.end(tx, who));
    return c.body(null, 204);
  });
}
