import { inSpace, KeteError } from '@kete/core';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';
import { installStarter } from './starter.ts';

/** Making a company, or entering one by an invitation. */
export function joinRoutes(app: App, { companies }: Services) {
  app.post('/v1/companies', async (c) =>
    c.json(await companies.create(c.get('account'), (await json(c)).name), 201),
  );
  app.post('/v1/join', async (c) =>
    c.json({ company: await companies.join(c.get('account'), (await json(c)).token) }),
  );
}

/** The people of a company, its door, and its first loop. */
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
      await work.leaveTeams(tx, id(c));
      await work.removeBriefings(tx, { person: id(c) });
    });
    return c.body(null, 204);
  });
  co.post('/door', may('manage'), async (c) =>
    c.json({ url: await companies.openDoor(c.get('company')) }, 201),
  );

  /** Fills an empty company with a first loop, ready to try. */
  co.post('/starter', may('manage'), async (c) => {
    const { id: owner, locale } = c.get('account');
    await here(c, (tx) => installStarter(tx, engine, owner, locale));
    return c.body(null, 201);
  });
}
