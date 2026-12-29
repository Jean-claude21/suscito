// Looking at it all together: what moved, what is seen outside, what is decided.
import { KeteError, type Scoped } from '@kete/core';
import { type Place, ReviewInput, SignInput } from '@kete/goals';
import { read } from '@kete/work';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  inCompany,
  json,
  may,
  me,
  type Services,
} from '../../platform/http.ts';
import { dayOf } from './day.ts';
import { type Sight, sightOf } from './sight.ts';

/** The whole company, looked at at once: only whoever manages it does. */
const ALL = 'company';
const WEEK = 7 * 86_400_000;
const weekBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - WEEK).toISOString().slice(0, 10);

export function reviewRoutes(co: App, { db, engine, hub }: Services) {
  const { goals, work, news } = engine;
  const { bets, reviews } = goals;
  const here = inCompany(db);
  const mine = (c: Asked) => c.get('account').id;
  const moved = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'goals');
  const sightFor = (c: Asked, tx: Scoped) =>
    sightOf(tx, work, { id: mine(c), manages: allowed(c, 'manage'), works: allowed(c, 'work') });
  const isOpen = (sight: Sight, place: Place) =>
    place.kind === ALL || sight.sees({ place, definition: { owner: '' } });

  co.get('/reviews', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const today = await dayOf(tx, work, mine(c));
        const sight = await sightFor(c, tx);
        const past = (await reviews.reviews(tx)).filter((r) => isOpen(sight, r.place));
        const open = (await goals.goals(tx)).filter(sight.sees);
        const known = new Set(open.map((g) => g.id));
        const since = past.find((r) => r.day < today)?.day ?? weekBefore(today);
        const was = await goals.figuresOn(tx, since);
        return {
          today,
          since,
          was: Object.fromEntries([...was].filter(([goal]) => known.has(goal))),
          signs: (await reviews.signs(tx)).filter((s) => known.has(s.goal)),
          reviews: past,
        };
      }),
    ),
  );

  co.post('/reviews', may('work'), async (c) => {
    const given = read(ReviewInput, await json(c));
    const company = c.get('company');
    const { made, people } = await here(c, async (tx) => {
      const today = await dayOf(tx, work, mine(c));
      const sight = await sightFor(c, tx);
      const { place } = given;
      const whole = place.kind === ALL;
      if (whole ? place.id !== company || !allowed(c, 'manage') : !sight.leads(place))
        throw new KeteError('not_allowed', 403);
      const teams = await work.teams(tx);
      const projects = await work.projects(tx);
      const held = (place.kind === 'team' ? teams : projects).find((p) => p.id === place.id);
      if (!whole && !held) throw new KeteError('bad_request');
      const of = (p: Place) => whole || (p.kind === place.kind && p.id === place.id);
      const followed = (await goals.goals(tx)).filter((g) => of(g.place) && !g.paused);
      const last = (await reviews.reviews(tx)).find(
        (r) => of(r.place) && r.place.kind === place.kind,
      );
      const since = last?.day ?? weekBefore(today);
      const tried = (await bets.bets(tx)).filter((b) => of(b.place));
      const made = await reviews.finish(tx, given, {
        by: mine(c),
        today,
        figures: {
          goals: followed.length,
          begun: tried.filter((b) => b.started && b.started >= since).length,
          ended: tried.filter((b) => b.closed && b.closed.on >= since).length,
        },
      });
      const concerned = whole
        ? [
            ...followed.map((g) => g.definition.owner),
            ...[...teams, ...projects].flatMap((p) => p.definition.lead ?? []),
          ]
        : held!.definition.members.flatMap((m) => (m.kind === 'person' ? m.id : []));
      return { made, people: [...new Set(concerned)].filter((p) => p !== mine(c)) };
    });
    moved(c);
    engine.told(() => news.reviewed(company, made.id, people, given.text));
    return c.json(made, 201);
  });

  /** Anyone who sees the goal notes what they saw outside. */
  co.post('/signs', may('work'), async (c) => {
    const given = read(SignInput, await json(c));
    const made = await here(c, async (tx) => {
      const sight = await sightFor(c, tx);
      if (!sight.sees(await goals.goal(tx, given.goal))) throw new KeteError('goal_unknown', 404);
      // A record it was seen in is one they see.
      if (given.record) await engine.base.get(tx, access(c), given.record);
      return reviews.note(tx, given, { by: me(c), today: await dayOf(tx, work, mine(c)) });
    });
    moved(c);
    return c.json(made, 201);
  });
  co.delete('/signs/:id', may('work'), async (c) => {
    await here(c, async (tx) => {
      const sign = await reviews.sign(tx, id(c));
      const goal = await goals.goal(tx, sign.goal);
      const sight = await sightFor(c, tx);
      if (!sight.sees(goal)) throw new KeteError('sign_unknown', 404);
      const theirs = sign.by.id === mine(c) || goal.definition.owner === mine(c);
      if (!theirs && !sight.leads(goal.place)) throw new KeteError('not_allowed', 403);
      await reviews.dismiss(tx, sign.id);
    });
    moved(c);
    return c.body(null, 204);
  });
}
