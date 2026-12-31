import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase } from '@kete/base';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  runMigrations,
  type Scoped,
} from '@kete/core';
import { createTestDatabase, type TestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGoals, GoalDefinition, GOALS_MIGRATIONS, type How, standing } from './index.ts';

const goal = (more: object = {}) =>
  GoalDefinition.parse({
    text: 'Six orders',
    target: 10,
    start: '2026-01-01',
    by: '2026-12-31',
    owner: 'ann',
    ...more,
  });
/** Half of the year has gone. */
const today = '2026-07-02';

describe('where one stands', () => {
  const how = (now: number | null, more: object = {}, at: object = {}) =>
    standing(goal(more), now, { today, ...at });
  it.each<[number | null, object, object, How]>([
    [5, {}, {}, 'good'],
    [4, {}, {}, 'watch'],
    [3, {}, {}, 'danger'],
    [10, {}, {}, 'reached'],
    // Aiming high, most of it is a success.
    [3.6, { kind: 'bold' }, {}, 'good'],
    [2.6, { kind: 'bold' }, {}, 'watch'],
    [2, { kind: 'bold' }, {}, 'danger'],
    [null, {}, {}, 'unknown'],
    [0, {}, { today: '2026-01-15' }, 'early'],
    [0, {}, { today: '2025-12-31' }, 'not_begun'],
    [9, {}, { today: '2027-01-02' }, 'missed'],
    [7, { kind: 'bold' }, { today: '2027-01-02' }, 'reached'],
    // A limit passed comes before a good figure, a pause before all.
    [10, {}, { broken: true }, 'broken'],
    [10, {}, { broken: true, paused: true }, 'paused'],
    // Fewer days is better.
    [15, { side: 'most', from: 20, target: 10 }, {}, 'good'],
    [19, { side: 'most', from: 20, target: 10 }, {}, 'danger'],
    [9, { side: 'most', from: 20, target: 10 }, {}, 'reached'],
    // Already there: it is held, not climbed.
    [95, { from: 92, target: 90 }, {}, 'reached'],
    [85, { from: 92, target: 90 }, {}, 'watch'],
  ])('%s %j %j is %s', (now, more, at, expected) => {
    expect(how(now, more, at).how).toBe(expected);
  });
  it('says where one should be, and where this pace leads', () => {
    const at = how(4);
    expect(at.expected).toBeCloseTo(5, 1);
    expect(at.end).toBeCloseTo(8, 1);
    expect(at).toMatchObject({ done: 0.4 });
  });
  it('never leads a share over a hundred, nor a number of things under none', () => {
    const share = {
      count: { model: randomUUID(), of: 'share', good: [{ field: 'a', is: 'filled' }] },
    };
    expect(how(80, { ...share, target: 90, from: 10 }).end).toBe(100);
    expect(how(6, { side: 'most', from: 20, target: 2 }).end).toBe(0);
  });
  it('refuses what cannot be counted', () => {
    const count = (of: object) => () => goal({ count: { model: randomUUID(), ...of } });
    expect(count({ of: 'sum' })).toThrow();
    expect(count({ of: 'share' })).toThrow();
    expect(() => goal({ by: '2026-01-01' })).toThrow();
  });
});

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
describe.skipIf(!url)('goals', () => {
  let server: TestDatabase;
  let db: Database;
  const base = createBase({});
  const goals = createGoals({ base });
  const space = randomUUID();
  const model = randomUUID();
  const other = randomUUID();
  const place = { kind: 'team', id: randomUUID() };
  const ids = Array.from({ length: 6 }, () => randomUUID());
  const run = <T>(job: (tx: Scoped) => Promise<T>, reach?: object) =>
    inSpace(db, space, job, reach ? { viewer: 'bob', reach: JSON.stringify(reach) } : {});
  const write = (ops: object[]) =>
    run((tx) =>
      base.write(tx, manage, {
        actor: { kind: 'person', id: 'ann' },
        via: 'app',
        ops: ops as never,
      }),
    );
  const save = (more: object, extra: object = {}) =>
    run((tx) =>
      goals.save(tx, { place, definition: { ...goal(), ...more } as never, ...extra }, today),
    );
  const shown = (id: string, day = today) =>
    run(async (tx) => goals.show(tx, await goals.goal(tx, id), day));
  const code = async (job: Promise<unknown>) =>
    job.then(
      () => 'done',
      (e: { code?: string }) => e.code,
    );
  const done = [{ field: 'step', is: 'any', value: ['out'] }];

  beforeAll(async () => {
    server = await createTestDatabase(url!);
    db = createDatabase(server.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, GOALS_MIGRATIONS]);
    const euro = (amount: string, currency = 'EUR') => ({ amount, currency });
    await write([
      {
        kind: 'model.create',
        id: model,
        name: 'Things',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'choice', key: 'step', label: 'Step', options: ['idea', 'out'] },
          { kind: 'date', key: 'day', label: 'Day' },
          { kind: 'money', key: 'cost', label: 'Cost' },
        ],
      },
      {
        kind: 'model.create',
        id: other,
        name: 'Others',
        fields: [{ kind: 'text', key: 'title', label: 'Name' }],
      },
      ...[
        { step: 'out', day: '2026-02-01', cost: euro('100.50') },
        { step: 'out', day: '2026-03-01', cost: euro('49.50') },
        { step: 'idea', day: '2026-03-02', cost: euro('1000') },
        { step: 'out', day: '2025-12-31', cost: euro('7') },
        { step: 'out', day: '2026-04-01' },
      ].map((values, i) => ({
        kind: 'record.create',
        id: ids[i],
        model,
        values: { title: `T${i}`, ...values },
      })),
    ]);
  }, 60_000);
  afterAll(async () => {
    await db?.end();
    await server?.drop();
  });

  it('counts, adds up, averages and shares, from the day it begins', async () => {
    const of = async (count: object, more: object = {}) => {
      const { id } = await save({ count: { model, since: 'day', ...count }, target: 90, ...more });
      const { now } = await shown(id);
      await run((tx) => goals.remove(tx, id));
      return now;
    };
    expect(await of({ where: done })).toBe(3);
    expect(await of({ where: done, since: undefined })).toBe(4);
    expect(await of({ of: 'sum', field: 'cost', where: done })).toBe(150);
    expect(await of({ of: 'average', field: 'cost', where: done })).toBe(75);
    expect(await of({ of: 'share', good: done })).toBe(75);
    expect(
      await of({ of: 'share', good: done, where: [{ field: 'title', is: 'equal', value: 'x' }] }),
    ).toBeNull();
  });

  it('tells which records are counted, and what leaves the others out', async () => {
    const { id } = await save({ count: { model, since: 'day', where: done } });
    const told = await run(async (tx) =>
      goals.counted(tx, manage, await goals.goal(tx, id), 'goal', today),
    );
    expect(told.figure).toMatchObject({ value: 3, kept: 3, of: 5 });
    expect(told.records!.kept.map((r) => r.title).sort()).toEqual(['T0', 'T1', 'T4']);
    expect(
      Object.fromEntries(told.records!.left.map((l) => [l.record.title, l.because.field])),
    ).toEqual({ T2: 'step', T3: 'day' });
    // The total is whole for someone who sees none of them; the records are not theirs.
    const reach = { me: 'bob', rest: 'none', models: {} };
    const less = await run(async (tx) => {
      const g = await goals.goal(tx, id);
      const access: Access = { level: 'read', models: { [model]: { see: false } } };
      return {
        now: (await goals.show(tx, g, today)).now,
        told: await goals.counted(tx, access, g, 'goal', today),
      };
    }, reach);
    expect(less.now).toBe(3);
    expect(less.told).toMatchObject({ figure: { value: 3 }, records: null });
    await run((tx) => goals.remove(tx, id));
  });

  it('keeps one figure a day, only when it moved, and begins again with another count', async () => {
    const { id } = await save({ count: { model, since: 'day', where: done } });
    const points = async () => (await run((tx) => goals.story(tx, id))).points;
    expect(await points()).toEqual([{ day: today, value: 3 }]);
    expect(await run((tx) => goals.noted(tx, [model], '2026-07-03'))).toBe(0);
    await write([{ kind: 'record.update', record: ids[2], values: { step: 'out' } }]);
    expect(await run((tx) => goals.noted(tx, [other], '2026-07-03'))).toBe(0);
    expect(await run((tx) => goals.noted(tx, [model], '2026-07-03'))).toBe(1);
    expect(await points()).toEqual([
      { day: today, value: 3 },
      { day: '2026-07-03', value: 4 },
    ]);
    const { definition } = await shown(id);
    await run((tx) =>
      goals.save(tx, { id, place, definition: { ...definition, target: 12 } }, today),
    );
    expect(await points()).toHaveLength(2);
    await run((tx) =>
      goals.save(
        tx,
        { id, place, definition: { ...definition, count: { ...definition.count!, where: [] } } },
        today,
      ),
    );
    expect(await points()).toEqual([{ day: today, value: 4 }]);
    await write([{ kind: 'record.update', record: ids[2], values: { step: 'idea' } }]);
    await run((tx) => goals.remove(tx, id));
  });

  it('is written by hand when nothing counts it, with who and when', async () => {
    const { id } = await save({ guard: { text: 'No more than ten', bound: 10 }, lever: null });
    const put = (part: 'goal' | 'lever' | 'guard', value: number) =>
      run((tx) => goals.write(tx, id, { part, value, by: 'ann', today }));
    expect((await shown(id)).standing.how).toBe('unknown');
    await put('goal', 6);
    expect(await shown(id)).toMatchObject({
      now: 6,
      hands: { goal: { value: 6, by: 'ann', on: today } },
      standing: { how: 'good' },
    });
    await put('guard', 11);
    expect(await shown(id)).toMatchObject({
      guard: { now: 11, broken: true },
      standing: { how: 'broken' },
    });
    expect(await code(put('lever', 1))).toBe('goal_counted');
    await run((tx) => goals.remove(tx, id));
  });

  it('follows three at once in a place, even asked together', async () => {
    const all = await Promise.all([1, 2, 3, 4, 5].map((i) => code(save({ text: `G${i}` }))));
    expect(all.filter((a) => a === 'done')).toHaveLength(3);
    expect(all.filter((a) => a === 'too_many_goals')).toHaveLength(2);
    const [first] = await run((tx) => goals.goals(tx));
    await save({ text: 'G6' }, { instead: first!.id });
    expect((await shown(first!.id)).standing.how).toBe('paused');
    expect(await code(run((tx) => goals.setPaused(tx, first!.id, false)))).toBe('too_many_goals');
    await run((tx) => goals.clear(tx, place));
    expect(await run((tx) => goals.goals(tx))).toEqual([]);
  });

  it('outlives a field that is gone, and refuses what means nothing', async () => {
    const { id } = await save({ count: { model, of: 'sum', field: 'cost' }, target: 9000 });
    const was = (await shown(id)).now;
    expect(await code(save({ count: { model, of: 'sum', field: 'nothing' } }))).toBe(
      'unknown_field',
    );
    expect(await code(save({ count: { model: randomUUID() } }))).toBe('model_unknown');
    expect(await code(save({ by: today }))).toBe('goal_day_gone');
    expect(
      await code(
        save({
          target: 120,
          count: { model, of: 'share', good: [{ field: 'title', is: 'filled' }] },
        }),
      ),
    ).toBe('goal_share');
    await run((tx) =>
      tx.query(
        `update goals set definition = jsonb_set(definition, '{count,field}', '"gone"') where id = $1`,
        [id],
      ),
    );
    expect(await shown(id)).toMatchObject({ now: was, lost: ['goal'] });
    expect(await run((tx) => goals.noted(tx, [model], today))).toBe(0);
    await run((tx) => goals.remove(tx, id));
  });

  it('is answered, and leads to a larger one without a circle', async () => {
    const { id } = await save({ text: 'Large' });
    const { id: small } = await save({ text: 'Small', serves: id });
    const say = (how: 'yes' | 'if' | 'kept', text: string) =>
      run((tx) => goals.say(tx, small, { who: 'bob', how, text }));
    expect(await code(say('if', ' '))).toBe('say_why');
    await say('if', 'Only with more hands');
    expect((await shown(small)).last).toMatchObject({ who: 'bob', how: 'if' });
    await say('kept', 'You will have them');
    expect((await run((tx) => goals.story(tx, small))).words.map((w) => w.how)).toEqual([
      'if',
      'kept',
    ]);
    expect(
      await code(
        run((tx) => goals.save(tx, { id, place, definition: goal({ serves: small }) }, today)),
      ),
    ).toBe('goal_circle');
    await run((tx) => goals.remove(tx, id));
    expect((await shown(small)).definition.serves).toBeNull();
  });
});
