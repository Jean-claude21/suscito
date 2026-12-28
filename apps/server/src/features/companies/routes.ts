import { inSpace, KeteError } from '@kete/core';
import { forgetRights } from '../rights/index.ts';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';

/** Making a company, or entering one by an invitation. */
export function joinRoutes(app: App, { db, engine, companies }: Services) {
  app.post('/v1/companies', async (c) =>
    c.json(await companies.create(c.get('account'), (await json(c)).name), 201),
  );
  app.post('/v1/join', async (c) => {
    const company = await companies.join(c.get('account'), (await json(c)).token);
    await inSpace(db, company, (tx) => engine.work.arrive(tx, c.get('account').id));
    return c.json({ company });
  });
}

/** The people of a company, and its first loop. */
export function companyRoutes(co: App, { db, engine, companies }: Services) {
  const { work } = engine;
  const here = inCompany(db);
  co.get('/members', async (c) => c.json(await companies.members(c.get('company'))));
  co.post('/members', may('manage'), async (c) =>
    c.json(
      { link: await companies.invite(c.get('company'), c.get('account'), await json(c)) },
      201,
    ),
  );
  co.post('/members/:id', async (c) => {
    const body = await json(c);
    const self = id(c) === c.get('account').id;
    // Everyone says when they are away; only who manages changes a role.
    if (c.get('role') !== 'admin' && (!self || 'role' in body))
      throw new KeteError('not_allowed', 403);
    await companies.setMember(c.get('company'), id(c), body);
    return c.body(null, 204);
  });
  co.delete('/members/:id', async (c) => {
    if (c.get('role') !== 'admin' && id(c) !== c.get('account').id)
      throw new KeteError('not_allowed', 403);
    // Their agents would lose the machine that makes them think.
    const held = await here(c, (tx) => work.agents(tx));
    if (held.some((a) => a.owner === id(c))) throw new KeteError('member_has_agents', 409);
    await companies.remove(c.get('company'), id(c));
    // As the company, not as whoever removes them: a briefing is seen by its person only.
    await inSpace(db, c.get('company'), async (tx) => {
      await work.leave(tx, id(c));
      await forgetRights(tx, id(c));
      await work.removeBriefings(tx, { person: id(c) });
    });
    return c.body(null, 204);
  });
}
