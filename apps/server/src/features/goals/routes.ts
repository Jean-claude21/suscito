import { isDeepStrictEqual } from 'node:util';
import { KeteError, type Scoped } from '@kete/core';
import { Count, GoalDefinition, type Goal, PARTS, Place, type Shown } from '@kete/goals';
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
import { dayOf } from './day.ts';
import { placeThere, type Sight, sightOf } from './sight.ts';

const Saved = z.object({
  id: z.uuid().optional(),
  place: Place,
  definition: GoalDefinition,
  instead: z.uuid().optional(),
  /** It takes the place of the sentence the team had until now. */
  follows: z.boolean().default(false),
});
const Figure = z.object({ part: z.enum(PARTS), value: z.number().finite() });
const Said = z.object({
  how: z.enum(['yes', 'if', 'no', 'kept', 'changed', 'paused']),
  text: z.string().max(1000).default(''),
});
const countsOf = ({ count, lever, guard }: GoalDefinition) =>
  [count, lever?.count, guard?.count].flatMap((of) => of ?? []);
/** What only the one who leads the place answers. */
const DECIDES = ['kept', 'changed', 'paused'];

/** What one wants to reach, and where one stands. */
export function goalRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { goals, work } = engine;
  const here = inCompany(db);
  const moved = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'goals');
  const mine = (c: Asked) => c.get('account').id;

  /** The goal, for who may see it: an address tells nothing to the others. */
  async function seen(c: Asked, tx: Scoped, goal = id(c)): Promise<[Goal, Sight]> {
    const sight = await sightOf(tx, work, {
      id: mine(c),
      manages: allowed(c, 'manage'),
      works: allowed(c, 'work'),
    });
    const found = await goals.goal(tx, goal);
    if (!sight.sees(found)) throw new KeteError('goal_unknown', 404);
    return [found, sight];
  }
  const leading = async (c: Asked, tx: Scoped, place: Place) => {
    const sight = await sightOf(tx, work, {
      id: mine(c),
      manages: allowed(c, 'manage'),
      works: allowed(c, 'work'),
    });
    if (!sight.leads(place)) throw new KeteError('not_allowed', 403);
  };
  /** With what who looks may do of it. */
  const forWho = (c: Asked, sight: Sight, g: Shown) => {
    const change = sight.leads(g.place);
    const holds = g.definition.owner === mine(c) && allowed(c, 'work');
    return { ...g, may: { change, write: change || holds, say: allowed(c, 'work') && !change } };
  };

  co.get('/goals', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const today = await dayOf(tx, work, mine(c));
        const sight = await sightOf(tx, work, {
          id: mine(c),
          manages: allowed(c, 'manage'),
          works: allowed(c, 'work'),
        });
        const all = [];
        for (const g of (await goals.goals(tx)).filter(sight.sees))
          all.push(forWho(c, sight, await goals.show(tx, g, today)));
        return { today, goals: all };
      }),
    ),
  );
  co.get('/goals/:id', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const [g] = await seen(c, tx);
        const { place, definition } = g;
        return {
          ...(await goals.story(tx, id(c))),
          /** What the agents did since it began, there. A project has no work of its own. */
          called:
            place.kind === 'project'
              ? null
              : await work.calledSince(
                  tx,
                  definition.start,
                  place.kind === 'team' ? place.id : null,
                ),
        };
      }),
    ),
  );
  /** The records behind one of its figures, as far as who asks sees them. */
  co.get('/goals/:id/counted/:part', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const [g] = await seen(c, tx);
        const part = read(z.enum(PARTS), c.req.param('part'));
        return goals.counted(tx, access(c), g, part, await dayOf(tx, work, mine(c)));
      }),
    ),
  );
  /** What a count would give, before it is kept. */
  co.post('/goals/try', may('work'), async (c) => {
    const given = read(z.object({ count: Count, start: z.iso.date() }), await json(c));
    return c.json(
      await here(c, async (tx) =>
        goals.trial(tx, access(c), given, await dayOf(tx, work, mine(c))),
      ),
    );
  });
  co.post('/goals', may('work'), async (c) => {
    const { follows, ...given } = read(Saved, await json(c));
    // A person who is here, and who may do something of it.
    const role = await companies.role(c.get('company'), given.definition.owner).catch(() => null);
    if (!role || role === 'reader') throw new KeteError('goal_owner', 400);
    const saved = await here(c, async (tx) => {
      const today = await dayOf(tx, work, mine(c));
      await leading(c, tx, given.place);
      await placeThere(tx, work, given.place);
      const was = given.id ? (await seen(c, tx, given.id))[0].definition : undefined;
      const { serves } = given.definition;
      // What it leads to is a goal they see; what it counts, a table they see. What was there stays.
      if (serves && serves !== was?.serves) await seen(c, tx, serves);
      const known = was ? countsOf(was) : [];
      for (const count of countsOf(given.definition))
        if (!known.some((k) => isDeepStrictEqual(k, count)))
          await goals.trial(tx, access(c), { count, start: given.definition.start }, today);
      const made = await goals.save(tx, given, today);
      if (follows && given.place.kind === 'team') {
        const team = (await work.teams(tx)).find((t) => t.id === given.place.id)!;
        await work.saveTeam(tx, {
          id: team.id,
          definition: { ...team.definition, objective: null },
        });
      }
      return made;
    });
    moved(c);
    if (follows) hub.tell(`company:${c.get('company')}`, 'work');
    return c.json(saved, given.id ? 200 : 201);
  });
  co.put('/goals/:id/paused', may('work'), async (c) => {
    const { paused } = read(z.object({ paused: z.boolean() }), await json(c));
    await here(c, async (tx) => {
      const [g] = await seen(c, tx);
      await leading(c, tx, g.place);
      await goals.setPaused(tx, g.id, paused);
    });
    moved(c);
    return c.body(null, 204);
  });
  co.put('/goals/:id/figure', may('work'), async (c) => {
    const given = read(Figure, await json(c));
    await here(c, async (tx) => {
      const [g, sight] = await seen(c, tx);
      if (!sight.leads(g.place) && g.definition.owner !== mine(c))
        throw new KeteError('not_allowed', 403);
      await goals.write(tx, g.id, {
        ...given,
        by: mine(c),
        today: await dayOf(tx, work, mine(c)),
      });
    });
    moved(c);
    return c.body(null, 204);
  });
  /** Anyone who sees it answers to it; who leads says what comes of it. */
  co.post('/goals/:id/say', may('work'), async (c) => {
    const said = read(Said, await json(c));
    await here(c, async (tx) => {
      const [g, sight] = await seen(c, tx);
      const decides = DECIDES.includes(said.how);
      if (decides !== sight.leads(g.place)) throw new KeteError('not_allowed', 403);
      await goals.say(tx, g.id, { who: mine(c), ...said });
      if (said.how === 'paused') await goals.setPaused(tx, g.id, true);
    });
    moved(c);
    return c.body(null, 204);
  });
  co.delete('/goals/:id', may('work'), async (c) => {
    await here(c, async (tx) => {
      const [g] = await seen(c, tx);
      await leading(c, tx, g.place);
      await goals.remove(tx, g.id);
    });
    moved(c);
    return c.body(null, 204);
  });
}
