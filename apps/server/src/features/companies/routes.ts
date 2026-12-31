import { inSpace, KeteError } from '@kete/core';
import { note } from '../history/index.ts';
import { createPace } from '../../platform/pace.ts';
import { eraseAccount, eraseCompany, holdsOf, leaveCompany } from './erase.ts';
import { type App, id, inCompany, json, may, me, type Services } from '../../platform/http.ts';

/** Making a company, or entering one by an invitation. */
export function joinRoutes(app: App, { db, engine, companies, accounts, places, log }: Services) {
  app.post('/v1/companies', async (c) =>
    c.json(await companies.create(c.get('account'), (await json(c)).name), 201),
  );
  app.post('/v1/join', async (c) => {
    const company = await companies.join(c.get('account'), (await json(c)).token);
    await inSpace(db, company, async (tx) => {
      const { id: who, name } = c.get('account');
      await engine.work.arrive(tx, who);
      await note(tx, { kind: 'person', id: who }, { what: 'member', did: 'joined', on: who, name });
    });
    return c.json({ company });
  });

  // ---- leaving for good
  const guess = createPace(10);
  app.get('/v1/me/holds', async (c) => c.json(await holdsOf(db, c.get('account').id)));
  app.post('/v1/me/erase', async (c) => {
    const who = c.get('account');
    guess(who.id);
    await accounts.isTheirs(who.id, (await json(c)).password);
    if ((await holdsOf(db, who.id)).length) throw new KeteError('account_held', 409);
    for (const { id: company } of await companies.of(who.id)) {
      await companies.remove(company, who.id);
      await leaveCompany(db, engine, company, who.id);
    }
    // Where their agents thought: at the host first, then here.
    for (const place of await places.seen(who.id)) await places.remove(who.id, place.id);
    await eraseAccount(db, who.id);
    accounts.farewell(who).catch((error) => log('farewell mail', error));
    return c.body(null, 204);
  });
}

/** The people of a company, and its first loop. */
export function companyRoutes(co: App, { db, engine, companies, hub, log }: Services) {
  const { work, absences } = engine;
  const here = inCompany(db);
  co.post('/name', may('manage'), async (c) => {
    const name = await companies.rename(c.get('company'), (await json(c)).name);
    await here(c, (tx) => note(tx, me(c), { what: 'company', did: 'renamed', name }));
    return c.body(null, 204);
  });
  co.post('/erase', may('manage'), async (c) => {
    const { name, people } = await eraseCompany(db, engine, c.get('company'), (await json(c)).name);
    hub.tell(`company:${c.get('company')}`, 'ended');
    companies.ended(name, c.get('account'), people).catch((error) => log('ended mail', error));
    return c.body(null, 204);
  });
  co.get('/members', async (c) => c.json(await companies.members(c.get('company'))));
  co.post('/members', may('manage'), async (c) =>
    c.json(
      { link: await companies.invite(c.get('company'), c.get('account'), await json(c)) },
      201,
    ),
  );
  co.post('/members/:id', may('manage'), async (c) => {
    const body = await json(c);
    await companies.setMember(c.get('company'), id(c), body);
    // Who only reads decides for nobody.
    if (body.role === 'reader')
      await inSpace(db, c.get('company'), (tx) => absences.without(tx, id(c), false));
    return c.body(null, 204);
  });
  co.delete('/members/:id', async (c) => {
    if (c.get('role') !== 'admin' && id(c) !== c.get('account').id)
      throw new KeteError('not_allowed', 403);
    // Their agents would lose the machine that makes them think.
    const held = await here(c, (tx) => work.agents(tx));
    if (held.some((a) => a.owner === id(c))) throw new KeteError('member_has_agents', 409);
    await companies.remove(c.get('company'), id(c));
    await leaveCompany(db, engine, c.get('company'), id(c));
    return c.body(null, 204);
  });
}
