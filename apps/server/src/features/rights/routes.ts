import { mayWrite, ownOnly, sees } from '@kete/base';
import { inSpace, KeteError } from '@kete/core';
import { read } from '@kete/work';
import { z } from 'zod';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';
import { CASES, type Given, type Level, levelOf, OTHERS, Page } from './levels.ts';
import { knownOf, setRight } from './rights.ts';

/** Who sees what, set by who manages; what one sees oneself, and asking for more. */
export function rightRoutes(co: App, { db, engine, hub }: Services) {
  const { base, work } = engine;
  const here = inCompany(db);
  const whole = <T>(company: string, job: Parameters<typeof inSpace<T>>[2]) =>
    inSpace(db, company, job);
  const pageName = async (tx: Parameters<typeof setRight>[0], page: string) =>
    page === CASES
      ? null
      : ((await base.models(tx, { level: 'manage' })).find((m) => m.id === page)?.name ?? null);

  /** What the screens show or not. Whoever may do everything has no page here. */
  co.get('/rights/mine', async (c) => {
    const { access, cases } = c.get('limit');
    const models = await here(c, (tx) => base.models(tx, access));
    return c.json({
      role: c.get('role'),
      cases,
      models: Object.fromEntries(
        models.map((m): [string, Level] => [
          m.id,
          ownOnly(access, m.id) ? 'mine' : mayWrite(access, m.id) ? 'write' : 'read',
        ]),
      ),
    });
  });
  co.get('/rights', may('manage'), async (c) =>
    c.json(await here(c, async (tx) => (await knownOf(tx, [])).rules)),
  );
  co.put('/rights', may('manage'), async (c) => {
    const change = await json(c);
    await here(c, (tx) => setRight(tx, change));
    hub.tell(`company:${c.get('company')}`, 'rights');
    return c.body(null, 204);
  });
  /** What someone sees, page by page, and by which rule. */
  co.get('/rights/of/:id', may('manage'), async (c) =>
    c.json(
      await here(c, async (tx) => {
        const { rules, who } = await knownOf(tx, [id(c)]);
        const pages = (await base.models(tx, { level: 'manage' })).map((m) => m.id);
        return [...pages, CASES, OTHERS].map((page) => ({
          page,
          ...levelOf(rules, who.get(id(c))!, page),
        }));
      }),
    ),
  );
  /**
   * If this person asks this agent about this page, what happens. Read from the same accesses as what
   * really happens, and explained by the same rules.
   */
  const Check = z.object({ person: z.uuid(), agent: z.uuid(), page: z.uuid() });
  co.get('/rights/check', may('manage'), async (c) => {
    const asked = read(Check, c.req.query());
    return c.json(
      await here(c, async (tx) => {
        const agents = await work.agents(tx);
        const agent = agents.find((a) => a.id === asked.agent);
        if (!agent) throw new KeteError('agent_unknown', 404);
        const { rules, who } = await knownOf(tx, [asked.person, asked.agent]);
        if (!who.get(asked.person)!.role) throw new KeteError('nobody', 404);
        const together = await work.accessTogether(tx, agent, asked.person);
        const own = await work.accessTogether(tx, agent, null);
        const limited = !sees(own, asked.page);
        const others = [];
        if (limited)
          for (const other of agents)
            if (sees(await work.accessTogether(tx, other, asked.person), asked.page))
              others.push(other.id);
        const level = (one: string): Given => levelOf(rules, who.get(one)!, asked.page);
        return {
          yes: sees(together, asked.page),
          own: ownOnly(together, asked.page),
          person: level(asked.person),
          agent: { ...level(asked.agent), sees: !limited },
          others,
        };
      }),
    );
  });

  /** A closed page says its name and nothing else, to whoever is of the company. */
  co.get('/rights/page/:page', async (c) => {
    const page = read(Page, c.req.param('page'));
    return c.json(
      await whole(c.get('company'), async (tx) => {
        const { rules, who } = await knownOf(tx, [c.get('account').id]);
        const name = await pageName(tx, page);
        if (page !== CASES && !name) throw new KeteError('model_unknown', 404);
        return {
          name,
          level: levelOf(rules, who.get(c.get('account').id)!, page).level,
          asked: !!(await waiting(tx, c.get('account').id, page)),
        };
      }),
    );
  });
  const waiting = async (tx: Parameters<typeof setRight>[0], who: string, page: string) =>
    (await work.requests(tx, { state: 'open' })).find(
      (r) => r.kind === 'access' && r.body.who === who && r.body.page === page,
    );
  co.post('/rights/ask', async (c) => {
    const { page, note } = read(
      z.object({ page: Page, note: z.string().trim().max(500).default('') }),
      await json(c),
    );
    const { id: who, name } = c.get('account');
    await whole(c.get('company'), async (tx) => {
      // One at a time: asked twice at once, it is asked once.
      await tx.query('select pg_advisory_xact_lock(hashtextextended($1 || $2, 0))', [who, page]);
      const title = await pageName(tx, page);
      if (page === OTHERS || (page !== CASES && !title)) throw new KeteError('model_unknown', 404);
      if (await waiting(tx, who, page)) throw new KeteError('already_asked', 409);
      const { rows } = await tx.query<{ id: string }>(
        `select account_id as id from members where company_id = kete_space() and role = 'admin'
         order by joined_at limit 1`,
      );
      await work.askAccess(tx, rows[0]!.id, { who, name, page, title: title ?? '', note });
    });
    return c.body(null, 204);
  });
}
