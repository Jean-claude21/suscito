// What is tried for a goal: who writes it, who begins it, who concludes.
import type { Actor, Scoped } from '@kete/core';
import { KeteError } from '@kete/core';
import {
  type Bet,
  BetDefinition,
  Count,
  type Decision,
  DECISIONS,
  type Place,
  type ShownBet,
  VERDICTS,
} from '@kete/goals';
import { read, type Work } from '@kete/work';
import { isDeepStrictEqual } from 'node:util';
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
  me,
  type Services,
} from '../../platform/http.ts';
import { dayOf } from './day.ts';
import { type Sight, sightOf } from './sight.ts';

const Saved = z.object({
  id: z.uuid().optional(),
  goal: z.uuid(),
  definition: BetDefinition,
  follows: z.uuid().nullable().default(null),
  /** What was seen outside and led to it. */
  sign: z.uuid().optional(),
});
const Off = z.object({ to: z.iso.date(), why: z.string().max(500) });
const Ended = z.object({
  verdict: z.enum(VERDICTS),
  decision: z.enum(DECISIONS),
  lesson: z.string().trim().min(1).max(500),
  /** Who is told, among the agents. */
  agents: z.array(z.uuid()).max(30).default([]),
});

/** The place of a bet, seen as that of its goal. */
const asGoal = (b: Pick<Bet, 'place'>, owner = '') => ({ place: b.place, definition: { owner } });

/** A name no other skill has. */
async function free(tx: Scoped, work: Work, text: string): Promise<string> {
  const { rows } = await tx.query<{ name: string }>('select name from skills');
  const taken = new Set(rows.map((r) => r.name.toLowerCase()));
  const name = text.slice(0, 56).trim();
  for (let n = 1; ; n++) {
    const tried = n === 1 ? name : `${name} ${n}`;
    if (!taken.has(tried.toLowerCase())) return tried;
  }
}

/** What was concluded reaches the agents chosen: a way of working when it is kept, else a lesson. */
async function teach(
  tx: Scoped,
  work: Work,
  by: Actor,
  bet: Bet,
  { decision, lesson, agents }: { decision: Decision; lesson: string; agents: string[] },
): Promise<void> {
  if (!agents.length) return;
  if (decision === 'keep') {
    const { text, act } = bet.definition;
    const { id: skill } = await work.saveSkill(
      tx,
      { name: await free(tx, work, text), about: lesson, text: `${act}\n\n${lesson}` },
      { by, because: lesson },
    );
    for (const agent of agents) await work.giveSkill(tx, skill, { kind: 'agent', id: agent }, true);
    return;
  }
  for (const agent of agents) {
    const known = await work.lessons(tx, agent);
    if (!known.some((l) => l.text === lesson))
      await work.saveLesson(tx, by, { text: lesson, agent });
  }
}

export function betRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { goals, work } = engine;
  const { bets, reviews } = goals;
  const here = inCompany(db);
  const mine = (c: Asked) => c.get('account').id;
  const moved = (c: Asked, what = 'goals') => hub.tell(`company:${c.get('company')}`, what);
  const sightFor = (c: Asked, tx: Scoped) =>
    sightOf(tx, work, { id: mine(c), manages: allowed(c, 'manage'), works: allowed(c, 'work') });

  /** Whoever leads the place, or answers for the goal. */
  const decides = (c: Asked, sight: Sight, place: Place, owner: string | undefined) =>
    sight.leads(place) || (owner === mine(c) && allowed(c, 'work'));
  const ownerOf = async (tx: Scoped, goal: string | null) =>
    goal ? (await goals.goal(tx, goal)).definition.owner : undefined;

  /** The bet, for who may see its goal; and whether they decide of it. */
  async function seen(c: Asked, tx: Scoped): Promise<[Bet, boolean]> {
    const found = await bets.bet(tx, id(c));
    const owner = await ownerOf(tx, found.goal);
    const sight = await sightFor(c, tx);
    if (!sight.sees(asGoal(found, owner))) throw new KeteError('bet_unknown', 404);
    return [found, decides(c, sight, found.place, owner)];
  }
  async function deciding(c: Asked, tx: Scoped): Promise<Bet> {
    const [found, yes] = await seen(c, tx);
    if (!yes) throw new KeteError('not_allowed', 403);
    return found;
  }
  /** Whoever does it is here; a person who only reads does nothing. */
  async function doer(c: Asked, tx: Scoped, { who }: BetDefinition) {
    if (who.kind === 'agent') return void (await work.agent(tx, who.id));
    const role = await companies.role(c.get('company'), who.id).catch(() => null);
    if (!role || role === 'reader') throw new KeteError('bet_who', 400);
  }
  /** Those they may teach: anyone who manages, all; who leads a team or a project, those in it. */
  async function pupils(c: Asked, tx: Scoped, place: Place, chosen: string[]) {
    for (const agent of chosen) await work.agent(tx, agent);
    if (allowed(c, 'manage')) return;
    const all = place.kind === 'team' ? await work.teams(tx) : await work.projects(tx);
    const within = all.find((p) => p.id === place.id)?.definition.members ?? [];
    if (chosen.some((a) => !within.some((m) => m.id === a)))
      throw new KeteError('not_allowed', 403);
  }

  co.get('/bets', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const today = await dayOf(tx, work, mine(c));
        const sight = await sightFor(c, tx);
        const owners = new Map((await goals.goals(tx)).map((g) => [g.id, g.definition.owner]));
        const all: (ShownBet & { may: boolean })[] = [];
        for (const b of await bets.bets(tx)) {
          const owner = b.goal ? owners.get(b.goal) : undefined;
          if (b.state === 'refused' || !sight.sees(asGoal(b, owner))) continue;
          all.push({
            ...(await bets.shown(tx, b, today)),
            may: decides(c, sight, b.place, owner),
          });
        }
        return { today, bets: all };
      }),
    ),
  );

  /** What would be compared, before it is kept: with what was, over as many days. */
  co.post('/bets/try', may('work'), async (c) => {
    const { count, review } = read(z.object({ count: Count, review: z.iso.date() }), await json(c));
    return c.json(
      await here(c, async (tx) => {
        const today = await dayOf(tx, work, mine(c));
        await goals.trial(tx, access(c), { count, start: today }, today);
        return { before: await bets.beforeOf(tx, { count, review, from: null }, today) };
      }),
    );
  });

  /** Written by whoever decides, it begins; by anyone else who sees the goal, it waits. */
  co.post('/bets', may('work'), async (c) => {
    const { sign, ...given } = read(Saved, await json(c));
    const made = await here(c, async (tx) => {
      const today = await dayOf(tx, work, mine(c));
      const goal = await goals.goal(tx, given.goal);
      const sight = await sightFor(c, tx);
      if (!sight.sees(goal)) throw new KeteError('goal_unknown', 404);
      const begin = decides(c, sight, goal.place, goal.definition.owner);
      const old = given.id ? await bets.bet(tx, given.id) : undefined;
      if (old && !begin) throw new KeteError('not_allowed', 403);
      await doer(c, tx, given.definition);
      const { count } = given.definition;
      if (count && !isDeepStrictEqual(count, old?.definition.count))
        await goals.trial(tx, access(c), { count, start: today }, today);
      if (sign && (await reviews.sign(tx, sign)).goal !== goal.id)
        throw new KeteError('bad_request');
      const saved = await bets.save(tx, given, { by: me(c), begin, today });
      if (sign) await reviews.used(tx, sign, saved.id);
      return { ...saved, begun: begin };
    });
    moved(c);
    return c.json(made, given.id ? 200 : 201);
  });

  co.post('/bets/:id/begin', may('work'), async (c) => {
    await here(c, async (tx) => {
      const b = await deciding(c, tx);
      await doer(c, tx, b.definition);
      await bets.begin(tx, b.id, await dayOf(tx, work, mine(c)));
    });
    moved(c);
    return c.body(null, 204);
  });
  /** Declined, with why: an agent keeps it in mind. */
  co.post('/bets/:id/refuse', may('work'), async (c) => {
    const { why } = read(z.object({ why: z.string().max(300) }), await json(c));
    if (!why.trim()) throw new KeteError('say_why', 400);
    await here(c, async (tx) => {
      const b = await deciding(c, tx);
      await bets.refuse(tx, b.id);
      if (b.by.kind !== 'agent') return;
      const text = `« ${b.definition.text.slice(0, 180)} » : ${why.trim()}`;
      await work.saveLesson(tx, me(c), { text, agent: b.by.id });
    });
    moved(c);
    moved(c, 'lessons');
    return c.body(null, 204);
  });
  /** What no record tells is written by whoever does it, or decides of it. */
  co.put('/bets/:id/figures', may('work'), async (c) => {
    const given = await json(c);
    await here(c, async (tx) => {
      const [b, yes] = await seen(c, tx);
      if (!yes && b.definition.who.id !== mine(c)) throw new KeteError('not_allowed', 403);
      await bets.write(tx, b.id, given as never);
    });
    moved(c);
    return c.body(null, 204);
  });
  co.put('/bets/:id/review', may('work'), async (c) => {
    const given = read(Off, await json(c));
    await here(c, async (tx) => {
      const b = await deciding(c, tx);
      await bets.putOff(tx, b.id, { ...given, by: mine(c), today: await dayOf(tx, work, mine(c)) });
    });
    moved(c);
    return c.body(null, 204);
  });
  co.post('/bets/:id/close', may('work'), async (c) => {
    const { agents, ...said } = read(Ended, await json(c));
    await here(c, async (tx) => {
      const b = await deciding(c, tx);
      await pupils(c, tx, b.place, agents);
      await bets.close(tx, b.id, said, { by: mine(c), today: await dayOf(tx, work, mine(c)) });
      await teach(tx, work, me(c), b, { ...said, agents });
    });
    moved(c);
    moved(c, 'lessons');
    moved(c, 'work');
    return c.body(null, 204);
  });
}
