import { KeteError } from '@kete/core';
import { backFor, type Connection, rightOn } from '@kete/tools';
import { read } from '@kete/work';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  type App,
  type Asked,
  type Env,
  id,
  inCompany,
  json,
  may,
  type Services,
} from '../../platform/http.ts';
import { whoIs } from '../accounts/index.ts';

const Holder = z.templateLiteral([z.enum(['agent', 'team']), ':', z.uuid()]);

/** As a screen shows it: never what opens it, nor the shapes only an agent reads. */
const shown = (c: Connection) => ({
  id: c.id,
  owner: c.owner,
  name: c.name,
  host: new URL(c.url).hostname,
  state: c.state,
  shared: c.shared,
  agents: c.agents,
  teams: c.teams,
  modes: c.modes,
  at: c.at,
  tools: c.tools.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    reads: t.reads,
    right: rightOn(c, t),
    limit: c.rights[t.name],
  })),
});

export function toolRoutes(co: Hono<Env>, { db, connections }: Services) {
  const here = inCompany(db);
  co.get('/tools', async (c) => c.json((await here(c, connections.list)).map(shown)));
  co.post('/tools', may('work'), async (c) =>
    c.json(await connections.connect(c.get('company'), c.get('account').id, await json(c)), 201),
  );
  co.patch('/tools/:id', may('work'), async (c) => {
    const given = await json(c);
    return c.json(
      shown(await here(c, (tx) => connections.change(tx, id(c), c.get('account').id, given))),
    );
  });
  const give = (given: boolean) => async (c: Asked) => {
    const [kind, to] = read(Holder, c.req.param('holder')).split(':') as ['agent' | 'team', string];
    return c.json(
      shown(
        await here(c, (tx) =>
          connections.give(tx, id(c), c.get('account').id, { kind, id: to }, given),
        ),
      ),
    );
  };
  co.put('/tools/:id/on/:holder', may('work'), give(true));
  co.delete('/tools/:id/on/:holder', may('work'), give(false));
  co.put('/tools/:id/modes/:agent', may('work'), async (c) => {
    const { mode } = await json(c);
    const agent = read(z.uuid(), c.req.param('agent'));
    return c.json(
      shown(
        await here(c, (tx) =>
          connections.settle(tx, id(c), c.get('account').id, agent, mode ?? null),
        ),
      ),
    );
  });
  co.post('/tools/:id/renew', may('work'), async (c) =>
    c.json(await connections.renew(c.get('company'), c.get('account').id, id(c))),
  );
  co.delete('/tools/:id', may('work'), async (c) => {
    await here(c, (tx) =>
      connections.remove(tx, id(c), c.get('account').id, c.get('role') === 'admin'),
    );
    return c.body(null, 204);
  });
  co.get('/tools/:id/uses', async (c) =>
    c.json(await here(c, (tx) => connections.uses(tx, id(c)))),
  );
}

/** Where a service sends a person back, and what it may read of us. */
export function toolBack(
  app: App,
  { accounts, companies, connections, publicUrl, log, card }: Services & { card: object },
) {
  app.get('/tools/client.json', (c) =>
    c.json({ client_id: `${publicUrl}/tools/client.json`, client_uri: publicUrl, ...card }),
  );
  app.get('/tools/back', async (c) => {
    const params = new URL(c.req.url).searchParams;
    const account = await whoIs(accounts, c);
    if (!account) return c.redirect('/', 303);
    const found = backFor(params);
    if (!found) return c.redirect('/', 303);
    const page = `/c/${found.space}/connections`;
    try {
      // Theirs only: a link made by someone else opens nothing.
      await companies.role(found.space, account.id);
      await connections.finish(found.space, account.id, found.id, params);
      return c.redirect(`${page}?linked=${found.id}`, 303);
    } catch (error) {
      if (!(error instanceof KeteError)) log('sign in', error);
      const code = error instanceof KeteError ? error.code : 'internal';
      return c.redirect(`${page}?problem=${code}`, 303);
    }
  });
}
