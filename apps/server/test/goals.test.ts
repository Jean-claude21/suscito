/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { randomUUID } from 'node:crypto';
import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { goalFrom } from '../src/features/goals/index.ts';
import { fakeReader } from './reader.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

/** Ada manages, Bea leads the team, Cyd is in one below it, Dan in none, Eve only reads. */
describe.skipIf(!url)('goals', () => {
  const { reader } = fakeReader();
  let world: World;
  let [ada, bea, cyd, dan, eve]: Person[] = [];
  let c: string;
  let space: string;
  let table: string;
  let team: string;
  let below: string;
  let agent: string;
  let goal: string;
  const deals = Array.from({ length: 5 }, () => randomUUID());
  const count = () => ({
    model: table,
    of: 'count',
    where: [{ field: 'state', is: 'any', value: ['Won'] }],
  });
  const definition = (more: object = {}) => ({
    text: 'Win ten',
    target: 10,
    unit: 'won',
    start: day(-20),
    by: day(20),
    owner: bea!.id,
    count: count(),
    ...more,
  });
  const save = (who: Person, more: object = {}, rest: object = {}) =>
    who.post(`${c}/goals`, {
      place: { kind: 'team', id: team },
      definition: definition(more),
      ...rest,
    });
  const all = async (who: Person) => (await who.get(`${c}/goals`)).body.goals as any[];
  const seen = async (who: Person, id = goal) => (await all(who)).find((g) => g.id === id);
  const code = (a: { status: number; body: any }) => [a.status, a.body?.error?.code];
  const write = (ops: object[]) => ada!.post(`${c}/changes`, { ops });
  const saveTeam = (next: object, id?: string, parent?: string) =>
    ada!.post(`${c}/teams`, { ...(id && { id }), ...(parent && { parent }), definition: next });
  const isIn = (...who: string[]) => who.map((id) => ({ kind: 'person', id }));

  beforeAll(async () => {
    world = await createWorld(url!, undefined, { reader });
    [ada, bea, cyd, dan, eve] = await Promise.all(
      ['ada', 'bea', 'cyd', 'dan', 'eve'].map((name) => world.person(name)),
    );
    space = (await ada!.post('/v1/companies', { name: 'Works' })).body.id;
    c = `/v1/c/${space}`;
    for (const who of [bea, cyd, dan]) await world.join(c, ada!, who!, 'member');
    await world.join(c, ada!, eve!, 'reader');
    table = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: table,
        name: 'Deals',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'choice', key: 'state', label: 'State', options: ['Open', 'Won', 'Lost'] },
        ],
      },
      ...deals.map((record, i) => ({
        kind: 'record.create',
        model: table,
        id: record,
        values: { title: `Deal ${i}`, state: i < 2 ? 'Won' : 'Open' },
      })),
    ]);
    agent = (await ada!.post(`${c}/agents`, { definition: { name: 'Nora' } })).body.id;
    team = (
      await saveTeam({
        name: 'Sales',
        lead: bea!.id,
        members: [...isIn(bea!.id, eve!.id), { kind: 'agent', id: agent }],
        objective: { text: 'Sell more' },
      })
    ).body.id;
    below = (await saveTeam({ name: 'Calls', members: isIn(cyd!.id) }, undefined, team)).body.id;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors.filter((e) => !e.includes('draft'))).toEqual([]);
  });

  test('who leads writes one, on what is counted; it takes the place of the sentence', async () => {
    expect(code(await save(cyd!))).toEqual([403, 'not_allowed']);
    expect(code(await save(eve!))).toEqual([403, 'not_allowed']);
    expect(code(await save(bea!, { owner: agent }))).toEqual([400, 'goal_owner']);
    expect(code(await save(bea!, { owner: eve!.id }))).toEqual([400, 'goal_owner']);
    expect(code(await save(bea!, { by: day(-1) }))).toEqual([400, 'goal_day_gone']);
    expect(code(await save(bea!, { target: undefined }))).toEqual([400, 'bad_request']);
    const strange = { place: { kind: 'team', id: randomUUID() } };
    expect(code(await save(ada!, {}, strange))).toEqual([404, 'team_unknown']);
    const made = await save(bea!, {}, { follows: true });
    expect(made.status).toBe(201);
    goal = made.body.id;
    expect(await seen(bea!)).toMatchObject({ now: 2, may: { change: true, write: true } });
    const { teams } = (await ada!.get(`${c}/work`)).body;
    expect(teams.find((t: any) => t.id === team).definition.objective).toBeNull();
  });

  test('it is seen from the team, from below it, by who manages, and nowhere else', async () => {
    for (const who of [ada!, bea!, cyd!, eve!]) expect(await seen(who)).toBeTruthy();
    expect((await seen(cyd!)).may).toEqual({ change: false, write: false, say: true });
    expect((await seen(eve!)).may).toEqual({ change: false, write: false, say: false });
    expect(await all(dan!)).toEqual([]);
    for (const path of ['', '/counted/goal'])
      expect(code(await dan!.get(`${c}/goals/${goal}${path}`))).toEqual([404, 'goal_unknown']);
    expect(code(await dan!.post(`${c}/goals/${goal}/say`, { how: 'yes' }))).toEqual([
      404,
      'goal_unknown',
    ]);
    // As someone else sees it.
    const as = async (id: string) => {
      const answer = await fetch(`${world.url}${c}/goals`, {
        headers: { cookie: ada!.jar, 'x-see-as': id },
      });
      return ((await answer.json()) as any).goals.length;
    };
    expect([await as(dan!.id), await as(cyd!.id)]).toEqual([0, 1]);
  });

  test('a record changes: its figure is kept by itself, the newest last', async () => {
    await Promise.all(
      [2, 3, 4].map((i) =>
        write([{ kind: 'record.update', record: deals[i], values: { state: 'Won' } }]),
      ),
    );
    await world.engine.settle();
    expect((await seen(bea!)).now).toBe(5);
    const { points } = (await cyd!.get(`${c}/goals/${goal}`)).body;
    expect(points).toEqual([{ day: day(0), value: 5 }]);
    await write([{ kind: 'record.update', record: deals[4], values: { state: 'Lost' } }]);
    await until(async () => (await cyd!.get(`${c}/goals/${goal}`)).body.points[0].value === 4);
  });

  test('where the figure comes from, only as far as one may look', async () => {
    const { body } = await bea!.get(`${c}/goals/${goal}/counted/goal`);
    expect(body.figure.value).toBe(4);
    expect(body.records.kept).toHaveLength(4);
    expect(body.records.left).toMatchObject([{ because: { field: 'state' } }]);
    const closed = { who: { kind: 'one', id: cyd!.id }, page: table };
    const { status } = await ada!.put(`${c}/rights`, { ...closed, level: 'none' });
    expect(status).toBeLessThan(300);
    const hers = (await cyd!.get(`${c}/goals/${goal}/counted/goal`)).body;
    expect(hers).toMatchObject({ figure: { value: 4 }, records: null });
    expect((await seen(cyd!)).now).toBe(4);
  });

  test('one counts only what one sees, and keeps what another wrote', async () => {
    const led = { name: 'Calls', lead: cyd!.id, members: isIn(cyd!.id) };
    await saveTeam(led, below);
    const place = { place: { kind: 'team', id: below } };
    const refused = await save(cyd!, { owner: cyd!.id }, place);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    const trial = await cyd!.post(`${c}/goals/try`, { count: count(), start: day(-2) });
    expect(trial.status).toBeGreaterThanOrEqual(400);
    // Their own records only: the total would tell of the others.
    const part = { who: { kind: 'one', id: cyd!.id }, page: table, level: 'mine' };
    expect((await ada!.put(`${c}/rights`, part)).status).toBeLessThan(300);
    expect(code(await save(cyd!, { owner: cyd!.id }, place))).toEqual([403, 'goal_part_seen']);
    const { id } = (await save(ada!, { owner: cyd!.id }, place)).body;
    const own = (more: object) => save(cyd!, { owner: cyd!.id, ...more }, { ...place, id });
    expect((await own({ text: 'In other words' })).status).toBe(200);
    // Another way to count would tell what is closed to them.
    expect((await own({ count: { ...count(), where: [] } })).status).toBeGreaterThanOrEqual(400);
    expect((await cyd!.delete(`${c}/goals/${id}`)).status).toBe(204);
  });

  test('a figure by hand: by who answers for it, and refused to the others', async () => {
    const { id } = (await save(bea!, { count: null, owner: cyd!.id })).body;
    const put = (who: Person, value: unknown = 3) =>
      who.put(`${c}/goals/${id}/figure`, { part: 'goal', value });
    expect((await put(cyd!)).status).toBe(204);
    expect((await seen(bea!, id)).hands.goal).toEqual({ value: 3, by: cyd!.id, on: day(0) });
    expect(code(await put(cyd!, 'x'))).toEqual([400, 'bad_request']);
    expect((await put(dan!)).status).toBe(404);
    expect((await put(eve!)).status).toBe(403);
    const other = await cyd!.put(`${c}/goals/${goal}/figure`, { part: 'goal', value: 9 });
    expect(code(other)).toEqual([403, 'not_allowed']);
    // Answering for it is not changing it.
    expect((await cyd!.delete(`${c}/goals/${id}`)).status).toBe(403);
  });

  test('a fourth asks which one waits', async () => {
    await save(bea!, { text: 'Third' });
    const fourth = await save(bea!, { text: 'Fourth' });
    expect(code(fourth)).toEqual([409, 'too_many_goals']);
    const { goals } = fourth.body.error.details;
    expect(goals).toHaveLength(3);
    const made = await save(bea!, { text: 'Fourth' }, { instead: goals[2] });
    expect(made.status).toBe(201);
    expect((await seen(bea!, goals[2])).paused).toBe(true);
    const back = await bea!.put(`${c}/goals/${goals[2]}/paused`, { paused: false });
    expect(code(back)).toEqual([409, 'too_many_goals']);
    expect((await bea!.delete(`${c}/goals/${made.body.id}`)).status).toBe(204);
    expect((await bea!.delete(`${c}/goals/${goals[2]}`)).status).toBe(204);
  });

  test('one answers to it, and who leads answers back', async () => {
    const say = (who: Person, how: string, text = '') =>
      who.post(`${c}/goals/${goal}/say`, { how, text });
    expect(code(await say(cyd!, 'if'))).toEqual([400, 'say_why']);
    expect((await say(cyd!, 'if', 'With one more person')).status).toBe(204);
    expect((await say(cyd!, 'kept', 'No')).status).toBe(403);
    expect((await say(eve!, 'no', 'Never')).status).toBe(403);
    expect((await seen(bea!)).last).toMatchObject({ who: cyd!.id, how: 'if' });
    expect((await say(bea!, 'kept', 'She comes in May')).status).toBe(204);
    const { words } = (await cyd!.get(`${c}/goals/${goal}`)).body;
    expect(words.map((w: any) => w.how)).toEqual(['if', 'kept']);
  });

  test('its agents read it with its figure, and have no tool to change it', async () => {
    const told = await inSpace(world.db, space, (tx) => world.engine.work.aims(tx));
    expect(told.get(team)![0]).toBe(
      `Win ten: 4 won now, at least 10 won by ${day(20)}; a commitment`,
    );
  });

  test('a field that is gone breaks neither the page nor the records', async () => {
    const fields = [{ kind: 'text', key: 'title', label: 'Name' }];
    expect((await write([{ kind: 'model.update', model: table, fields }])).status).toBeLessThan(
      300,
    );
    const renamed = { kind: 'record.update', record: deals[0], values: { title: 'Again' } };
    expect((await write([renamed])).status).toBeLessThan(300);
    await world.engine.settle();
    expect(await seen(bea!)).toMatchObject({ now: 4, lost: ['goal'] });
    expect((await bea!.get(`${c}/goals/${goal}/counted/goal`)).body).toEqual({
      figure: null,
      records: null,
    });
  });

  test('a sentence becomes a goal, counted or by hand', async () => {
    const other = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: other,
        name: 'Visits',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'choice', key: 'state', label: 'State', options: ['Open', 'Won'] },
        ],
      },
    ]);
    const draft = (said: string, who = bea!) => who.post(`${c}/drafts`, { what: 'goal', said });
    expect((await draft('visits: 12 won by 2030-06-30')).body).toMatchObject({
      text: '12 won by 2030-06-30',
      kind: 'firm',
      side: 'least',
      target: 12,
      by: '2030-06-30',
      count: { model: other, where: [{ field: 'state', is: 'any', value: ['Won'] }] },
    });
    expect((await draft('Be happier')).body).toMatchObject({ target: null, by: null, count: null });
    expect((await draft('Be happier', eve!)).status).toBe(403);
  });

  test('a project is a place too; gone, what one wanted there goes with it', async () => {
    const project = (
      await ada!.post(`${c}/projects`, {
        definition: {
          name: 'The fair',
          objective: { text: 'Meet people' },
          members: isIn(dan!.id).map((m) => ({ ...m, part: '' })),
          pages: [randomUUID()],
        },
      })
    ).body;
    expect(project.definition.pages).toHaveLength(1);
    const place = { place: { kind: 'project', id: project.id } };
    const { id } = (await save(ada!, { count: null }, place)).body;
    expect((await all(dan!)).map((g) => g.id)).toEqual([id]);
    expect((await ada!.delete(`${c}/projects/${project.id}`)).status).toBe(204);
    expect(await all(dan!)).toEqual([]);
    expect((await ada!.delete(`${c}/teams/${team}`)).status).toBe(204);
    expect(await all(ada!)).toEqual([]);
  });

  test('the whole company is a place: everyone sees it, who manages sets it, agents read it', async () => {
    const whole = { place: { kind: 'company', id: space } };
    expect(code(await save(bea!, { text: 'Stay open' }, whole))).toEqual([403, 'not_allowed']);
    const other = { place: { kind: 'company', id: randomUUID() } };
    expect(code(await save(ada!, { text: 'Stay open' }, other))).toEqual([400, 'bad_request']);
    const made = await save(ada!, { text: 'Stay open', count: null, owner: ada!.id }, whole);
    expect(made.status).toBe(201);
    for (const who of [ada, bea, cyd, dan, eve])
      expect((await seen(who!, made.body.id)).may.change).toBe(who === ada);
    const { rows } = await inSpace(world.db, space, async (tx) => ({
      rows: (await world.engine.work.aims(tx)).get('company'),
    }));
    expect(rows).toEqual([expect.stringContaining('Stay open')]);
  });
});

describe('what was proposed is kept only where it means something', () => {
  const model: any = {
    id: randomUUID(),
    name: 'Réservations',
    fields: [
      { kind: 'choice', key: 'state', label: 'État', options: ['Payée', 'Annulée'] },
      { kind: 'money', key: 'price', label: 'Prix' },
      { kind: 'date', key: 'on', label: 'Le' },
      { kind: 'text', key: 'who', label: 'Nom' },
    ],
  };
  const from = (more: object) =>
    goalFrom({ text: 'x', table: 'reservations', target: 5, ...more }, [model]);
  const paid = { field: 'etat', values: ['payee'] };

  test('names are found whatever their accents', () => {
    expect(from({ measure: 'sum', field: 'prix', day: 'le', only: [paid] }).count).toEqual({
      model: model.id,
      of: 'sum',
      field: 'price',
      since: 'on',
      where: [{ field: 'state', is: 'any', value: ['Payée'] }],
      good: [],
    });
    expect(from({ measure: 'share', good: [paid] })).toMatchObject({
      unit: '%',
      count: { of: 'share', good: [{ field: 'state' }] },
    });
  });
  test('a doubt, and a person counts', () => {
    for (const wrong of [
      { table: 'Others' },
      { measure: 'sum', field: 'Nom' },
      { measure: 'share' },
      { only: [{ field: 'état', values: ['Unknown'] }] },
      { only: [{ field: 'Nom', values: ['x'] }] },
    ])
      expect(from(wrong).count).toBeNull();
  });
});
