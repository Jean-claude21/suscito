/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { randomUUID } from 'node:crypto';
import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

/** Ada manages, Bea leads the team, Cyd is in it, Dan in none, Eve only reads. */
describe.skipIf(!url)('bets', () => {
  let world: World;
  let [ada, bea, cyd, dan, eve]: Person[] = [];
  let c: string;
  let space: string;
  let table: string;
  let team: string;
  let nora: string;
  let other: string;
  let goal: string;
  const definition = (more: object = {}) => ({
    text: 'Calling back on the third day gets more answers',
    act: 'Nora prepares a call back on the third day',
    who: { kind: 'agent', id: nora },
    what: 'quotes answered',
    need: 50,
    unit: '%',
    count: {
      model: table,
      of: 'share',
      since: 'on',
      good: [{ field: 'state', is: 'any', value: ['Answered'] }],
    },
    review: day(10),
    ...more,
  });
  const save = (who: Person, more: object = {}, rest: object = {}) =>
    who.post(`${c}/bets`, { goal, definition: definition(more), ...rest });
  const all = async (who: Person) => (await who.get(`${c}/bets`)).body.bets as any[];
  const seen = async (who: Person, id: string) => (await all(who)).find((b) => b.id === id);
  const code = (a: { status: number; body: any }) => [a.status, a.body?.error?.code];
  const quotes = (on: string, n: number, answered: number) =>
    ada!.post(`${c}/changes`, {
      ops: Array.from({ length: n }, (_, i) => ({
        kind: 'record.create',
        model: table,
        values: { title: `Quote ${i}`, on, state: i < answered ? 'Answered' : 'Sent' },
      })),
    });
  const close = (who: Person, id: string, more: object = {}) =>
    who.post(`${c}/bets/${id}/close`, {
      verdict: 'yes',
      decision: 'keep',
      lesson: 'The third day is the right one',
      ...more,
    });
  const lessons = async (agent: string) =>
    ((await ada!.get(`${c}/lessons`)).body as any[]).filter((l) => l.agent === agent);

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea, cyd, dan, eve] = await Promise.all(
      ['ada', 'bea', 'cyd', 'dan', 'eve'].map((name) => world.person(name)),
    );
    space = (await ada!.post('/v1/companies', { name: 'Works' })).body.id;
    c = `/v1/c/${space}`;
    for (const who of [bea, cyd, dan]) await world.join(c, ada!, who!, 'member');
    await world.join(c, ada!, eve!, 'reader');
    table = randomUUID();
    await ada!.post(`${c}/changes`, {
      ops: [
        {
          kind: 'model.create',
          id: table,
          name: 'Quotes',
          fields: [
            { kind: 'text', key: 'title', label: 'Name' },
            { kind: 'date', key: 'on', label: 'Sent on' },
            { kind: 'choice', key: 'state', label: 'State', options: ['Sent', 'Answered'] },
          ],
        },
      ],
    });
    await quotes(day(-3), 10, 3);
    const agentNamed = async (name: string) =>
      (await ada!.post(`${c}/agents`, { definition: { name } })).body.id as string;
    nora = await agentNamed('Nora');
    other = await agentNamed('Otto');
    team = (
      await ada!.post(`${c}/teams`, {
        definition: {
          name: 'Sales',
          lead: bea!.id,
          members: [
            ...[bea!.id, cyd!.id, eve!.id].map((id) => ({ kind: 'person', id })),
            { kind: 'agent', id: nora },
          ],
        },
      })
    ).body.id;
    goal = (
      await bea!.post(`${c}/goals`, {
        place: { kind: 'team', id: team },
        definition: {
          text: 'Win ten',
          target: 10,
          start: day(-20),
          by: day(40),
          owner: bea!.id,
          guard: { text: 'Few discounts', bound: 3 },
        },
      })
    ).body.id;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  let bet: string;
  test('who decides begins it; anyone else in the team proposes, and it waits', async () => {
    expect(code(await save(eve!))).toEqual([403, 'not_allowed']);
    expect(code(await save(dan!))).toEqual([404, 'goal_unknown']);
    expect(code(await save(bea!, { need: 30 }))).toEqual([400, 'bet_already']);
    expect(code(await save(bea!, { who: { kind: 'person', id: eve!.id } }))).toEqual([
      400,
      'bet_who',
    ]);
    const begun = await save(bea!);
    expect([begun.status, begun.body.begun]).toEqual([201, true]);
    bet = begun.body.id;
    expect(await seen(bea!, bet)).toMatchObject({
      state: 'running',
      before: { value: 30, cases: 10 },
      may: true,
    });
    const { id, begun: hers } = (await save(cyd!, { text: 'Another idea' })).body;
    expect(hers).toBe(false);
    expect(await seen(cyd!, id)).toMatchObject({ state: 'asked', may: false });
    for (const [path, body] of [
      ['begin', {}],
      ['refuse', { why: 'x' }],
    ] as const)
      expect(code(await cyd!.post(`${c}/bets/${id}/${path}`, body))).toEqual([403, 'not_allowed']);
    expect((await save(cyd!, { need: 80 }, { id })).status).toBe(403);
    expect(code(await bea!.post(`${c}/bets/${id}/refuse`, { why: ' ' }))).toEqual([400, 'say_why']);
    expect((await bea!.post(`${c}/bets/${id}/refuse`, { why: 'Not now' })).status).toBe(204);
    expect(await seen(bea!, id)).toBeUndefined();
  });

  test('closed to another team, wherever one asks', async () => {
    expect(await all(dan!)).toEqual([]);
    for (const path of ['begin', 'close', 'refuse'])
      expect(
        (
          await dan!.post(`${c}/bets/${bet}/${path}`, {
            why: 'x',
            verdict: 'cant',
            decision: 'stop',
            lesson: 'x',
          })
        ).status,
      ).toBe(404);
    expect((await dan!.get(`${c}/reviews`)).body).toMatchObject({
      was: {},
      signs: [],
      reviews: [],
    });
  });

  test('once begun nothing moves; seven cases say nothing, eight do', async () => {
    expect(code(await save(bea!, { need: 90 }, { id: bet }))).toEqual([409, 'bet_moved']);
    await quotes(day(0), 7, 6);
    await world.engine.settle();
    expect(await seen(cyd!, bet)).toMatchObject({ since: { cases: 7 }, judged: { few: true } });
    expect(code(await close(bea!, bet))).toEqual([409, 'bet_verdict']);
    await quotes(day(0), 1, 1);
    expect(await seen(cyd!, bet)).toMatchObject({
      judged: { proposed: 'yes' },
      before: { value: 30 },
    });
    expect((await close(cyd!, bet)).status).toBe(403);
  });

  test('kept: a way of working is born, and only those chosen have it', async () => {
    // Who leads a team teaches those in it, no one else.
    expect(code(await close(bea!, bet, { agents: [other] }))).toEqual([403, 'not_allowed']);
    expect((await seen(bea!, bet)).state).toBe('running');
    expect((await close(bea!, bet, { agents: [nora] })).status).toBe(204);
    const { agents } = (await ada!.get(`${c}/work`)).body;
    const held = (id: string) => agents.find((a: any) => a.id === id).definition.skills;
    expect([held(nora).length, held(other).length]).toEqual([1, 0]);
    const skills = await inSpace(world.db, space, (tx) => world.engine.work.skills(tx));
    expect(skills).toMatchObject([{ about: 'The third day is the right one' }]);
    expect(await seen(cyd!, bet)).toMatchObject({
      state: 'done',
      closed: { decision: 'keep', since: { cases: 8 } },
    });
  });

  test('put off, then stopped: the lesson stays with the agent', async () => {
    const { id } = (
      await save(bea!, {
        text: 'Tuesday is read more',
        count: null,
        from: { value: 40, cases: 9 },
        did: { text: 'posts', target: 8 },
      })
    ).body;
    const figures = (who: Person) =>
      who.put(`${c}/bets/${id}/figures`, { did: 8, since: { value: 35, cases: 9 } });
    expect((await figures(cyd!)).status).toBe(403);
    expect((await figures(bea!)).status).toBe(204);
    expect(
      (await bea!.put(`${c}/bets/${id}/review`, { to: day(20), why: 'Holidays' })).status,
    ).toBe(204);
    expect(code(await close(bea!, id))).toEqual([409, 'bet_verdict']);
    const said = {
      verdict: 'no',
      decision: 'stop',
      lesson: 'The day changes nothing',
      agents: [nora],
    };
    expect((await close(bea!, id, said)).status).toBe(204);
    expect(await lessons(nora)).toMatchObject([{ text: 'The day changes nothing' }]);
  });

  test('the review: what moved, what is outside, what is decided, for those it concerns', async () => {
    const sign = { goal, kind: 'lost', text: 'A hotel chose another', source: 'Its e-mail' };
    expect((await eve!.post(`${c}/signs`, sign)).status).toBe(403);
    expect((await dan!.post(`${c}/signs`, sign)).status).toBe(404);
    const { id } = (await cyd!.post(`${c}/signs`, sign)).body;
    const made = await save(bea!, { text: 'A ready model keeps them' }, { sign: id });
    const { signs } = (await cyd!.get(`${c}/reviews`)).body;
    expect(signs).toMatchObject([{ id, bet: made.body.id, by: { id: cyd!.id } }]);
    const finish = (who: Person, place: object) =>
      who.post(`${c}/reviews`, { place, text: 'We go on.' });
    const mine = { kind: 'team', id: team };
    const whole = { kind: 'company', id: space };
    expect((await finish(cyd!, mine)).status).toBe(403);
    expect((await finish(bea!, whole)).status).toBe(403);
    expect((await finish(bea!, mine)).status).toBe(201);
    expect((await dan!.get(`${c}/reviews`)).body.reviews).toEqual([]);
    expect((await finish(ada!, { ...whole, id: randomUUID() })).status).toBe(403);
    expect((await finish(ada!, whole)).status).toBe(201);
    expect((await dan!.get(`${c}/reviews`)).body.reviews).toHaveLength(1);
    expect((await cyd!.get(`${c}/reviews`)).body.reviews).toMatchObject([
      { place: whole },
      { place: mine, figures: { goals: 1, begun: 3, ended: 2 } },
    ]);
    expect((await dan!.delete(`${c}/signs/${id}`)).status).toBe(404);
    expect((await cyd!.delete(`${c}/signs/${id}`)).status).toBe(204);
    await world.engine.settle();
  });

  test('an agent brings an idea and waits; it is told of what is tried, and changes nothing', async () => {
    await world.machine(ada!);
    const ask = async (who: Person, agent: string, use: string) => {
      const { id } = (
        await who.post(`${c}/talks`, { with: [{ kind: 'agent', id: agent }], text: `USE ${use}` })
      ).body;
      let said = '';
      await until(async () => {
        const { messages } = (await who.get(`${c}/cases/${id}`)).body;
        said = messages
          .slice(1)
          .map((m: any) => m.text)
          .join('\n');
        return !!said;
      });
      return said;
    };
    const idea = JSON.stringify({
      goal,
      believe: 'Sending a drawing helps',
      act: 'I add a drawing to each quote',
      counted: 'quotes answered',
      measure: definition().count,
      need: 95,
      review: day(15),
      seen: [{ text: 'Two of them asked for one' }],
    });
    expect(await ask(ada!, nora, 'read_objectives {}')).toContain('The day changes nothing');
    // What it says there, Dan reads: it sees no more than he does.
    expect(await ask(dan!, nora, 'read_objectives {}')).not.toContain('Win ten');
    expect(await ask(ada!, nora, `propose_bet ${idea}`)).toContain('A person will decide');
    const asked = (await all(bea!)).find((b) => b.state === 'asked');
    expect(asked).toMatchObject({
      by: { kind: 'agent', id: nora },
      definition: { who: { id: nora }, unit: '%' },
      seen: [{ text: 'Two of them asked for one' }],
    });
    expect(await ask(ada!, other, `propose_bet ${idea}`)).not.toContain('A person will decide');
    expect(await ask(ada!, other, 'list_teams {}')).not.toContain('Win ten');
    expect(await ask(ada!, nora, 'list_teams {}')).toContain('Win ten');
    const why = 'Drawings cost too much';
    expect((await bea!.post(`${c}/bets/${asked.id}/refuse`, { why })).status).toBe(204);
    expect((await lessons(nora)).at(-1).text).toContain(why);
    expect(await ask(ada!, nora, `propose_bet ${idea}`)).toContain('already declined');
  }, 60_000);
});
