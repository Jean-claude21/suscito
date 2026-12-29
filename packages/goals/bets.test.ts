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
import { createGoals, GOALS_MIGRATIONS, judge, type Verdict } from './index.ts';

const start = '2026-07-01';
/** Ten days: the ten before are what it is compared with. */
const review = '2026-07-11';
const later = '2026-07-12';

describe('what may be concluded', () => {
  const of = (now: number | null, cases: number, more: object = {}, day = later, was = 30) =>
    judge(
      { need: 50, side: 'least', review, ...more },
      { value: was, cases: 10 },
      { value: now, cases },
      day,
    );
  it.each<[number | null, number, object, string, number, Verdict, Verdict[]]>([
    [67, 12, {}, later, 30, 'yes', ['yes', 'early', 'cant']],
    [40, 12, {}, later, 30, 'no', ['no', 'early', 'cant']],
    // Seven cases say nothing, however good; before the day, it is too early.
    [100, 7, {}, later, 30, 'cant', ['early', 'cant']],
    [100, 7, {}, start, 30, 'early', ['early', 'cant']],
    [100, 8, {}, later, 30, 'yes', ['yes', 'early', 'cant']],
    [null, 0, {}, later, 30, 'cant', ['early', 'cant']],
    // As much as was asked, and no better than before.
    [55, 12, {}, later, 60, 'no', ['no', 'early', 'cant']],
    // Fewer days is better.
    [4, 9, { need: 5, side: 'most' }, later, 9, 'yes', ['yes', 'early', 'cant']],
    [6, 9, { need: 5, side: 'most' }, later, 9, 'no', ['no', 'early', 'cant']],
  ])('%s over %s cases %j on %s, from %s: %s', (now, cases, more, day, was, proposed, allowed) => {
    expect(of(now, cases, more, day, was)).toMatchObject({ proposed, allowed });
  });
});

const url = testDatabaseUrl();
describe.skipIf(!url)('bets, with a real database', () => {
  const base = createBase({});
  const goals = createGoals({ base });
  const { bets, reviews } = goals;
  const manage: Access = { level: 'manage' };
  let server: TestDatabase;
  let db: Database;
  const space = randomUUID();
  const model = randomUUID();
  const place = { kind: 'team', id: randomUUID() };
  let goal: string;
  const run = <T>(job: (tx: Scoped) => Promise<T>) => inSpace(db, space, job);
  const write = (ops: object[]) =>
    run((tx) =>
      base.write(tx, manage, {
        actor: { kind: 'person', id: 'ann' },
        via: 'app',
        ops: ops as never,
      }),
    );
  /** So many quotes of a day, and how many of them were answered. */
  const quotes = (day: string, all: number, answered: number) =>
    write(
      Array.from({ length: all }, (_, i) => ({
        kind: 'record.create',
        model,
        values: { title: `Q${i}`, day, ...(i < answered && { step: 'answered' }) },
      })),
    );
  const definition = (more: object = {}) => ({
    text: 'Calling back after three days gets more answers',
    act: 'Bob calls on the third day',
    who: { kind: 'agent', id: 'bob' },
    what: 'quotes answered',
    need: 50,
    unit: '%',
    count: {
      model,
      of: 'share',
      since: 'day',
      good: [{ field: 'step', is: 'any', value: ['answered'] }],
    },
    review,
    ...more,
  });
  const ann = { kind: 'person', id: 'ann' } as const;
  const save = (more: object = {}, extra: object = {}, begin = true, today = start) =>
    run((tx) =>
      bets.save(
        tx,
        { goal, definition: definition(more) as never, ...extra },
        {
          by: ann,
          begin,
          today,
        },
      ),
    );
  const shown = (id: string, day = later) =>
    run(async (tx) => bets.shown(tx, await bets.bet(tx, id), day));
  const close = (id: string, raw: object, today = later) =>
    run((tx) =>
      bets.close(tx, id, { lesson: 'Three days is right', ...raw } as never, { by: 'ann', today }),
    );
  const code = (job: Promise<unknown>) =>
    job.then(
      () => 'done',
      (e: { code?: string }) => e.code,
    );
  const drop = () => run((tx) => tx.query('delete from bets'));

  beforeAll(async () => {
    server = await createTestDatabase(url!);
    db = createDatabase(server.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, GOALS_MIGRATIONS]);
    await write([
      {
        kind: 'model.create',
        id: model,
        name: 'Quotes',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'choice', key: 'step', label: 'Step', options: ['sent', 'answered'] },
          { kind: 'date', key: 'day', label: 'Day' },
        ],
      },
    ]);
    // Long before, all were answered: it is not what it is compared with.
    await quotes('2026-01-10', 10, 10);
    await quotes('2026-06-25', 10, 3);
    goal = (
      await run((tx) =>
        goals.save(
          tx,
          {
            place,
            definition: {
              text: 'Six orders',
              target: 6,
              start: '2026-06-01',
              by: '2026-12-31',
              owner: 'ann',
              guard: { text: 'Few discounts', bound: 3 },
            },
          },
          start,
        ),
      )
    ).id;
  }, 60_000);
  afterAll(async () => {
    await db?.end();
    await server?.drop();
  });

  it('compares with as many days before, and what is before no longer moves', async () => {
    const { id } = await save();
    expect(await shown(id, start)).toMatchObject({
      before: { value: 30, cases: 10 },
      since: { value: null, cases: 0 },
      judged: { proposed: 'early' },
    });
    // Someone writes an old one afterwards: the start stays as it was.
    await quotes('2026-06-26', 10, 5);
    await quotes('2026-07-04', 7, 5);
    expect(await shown(id)).toMatchObject({
      before: { value: 30 },
      since: { cases: 7 },
      judged: { few: true, proposed: 'cant' },
    });
    expect(await code(close(id, { verdict: 'yes', decision: 'stop' }))).toBe('bet_verdict');
    expect(await code(close(id, { verdict: 'no', decision: 'stop' }))).toBe('bet_verdict');
    await quotes('2026-07-05', 1, 1);
    expect(await shown(id)).toMatchObject({
      since: { value: 75, cases: 8 },
      judged: { proposed: 'yes' },
    });
    expect(await code(close(id, { verdict: 'cant', decision: 'keep' }))).toBe('bet_keep');
    expect(await code(close(id, { verdict: 'yes', decision: 'keep', lesson: ' ' }))).toBe(
      'bad_request',
    );
    await run((tx) => goals.write(tx, goal, { part: 'guard', value: 5, by: 'ann', today: later }));
    await close(id, { verdict: 'yes', decision: 'change' });
    // Its figures are those of that day.
    await quotes('2026-07-06', 20, 0);
    expect(await shown(id)).toMatchObject({
      state: 'done',
      since: { value: 75, cases: 8 },
      closed: {
        verdict: 'yes',
        decision: 'change',
        by: 'ann',
        on: later,
        goal: { target: 6, broken: true },
      },
    });
    expect(await code(close(id, { verdict: 'yes', decision: 'stop' }))).toBe('bet_moved');
    await drop();
  });

  it('refuses what is no bet: already so, a day gone, a share over a hundred', async () => {
    expect(await code(save({ need: 20 }))).toBe('bet_already');
    expect(await code(save({ review: start }))).toBe('bet_day_gone');
    expect(await code(save({ need: 120 }))).toBe('goal_share');
    expect(await code(save({ count: { model: randomUUID() } }))).not.toBe('done');
    expect(await code(save({ act: ' ' }))).toBe('bad_request');
    await run((tx) => goals.setPaused(tx, goal, true));
    expect(await code(save())).toBe('goal_paused');
    await run((tx) => goals.setPaused(tx, goal, false));
  });

  it('once begun, only the day of the verdict moves, and it says why', async () => {
    const { id } = await save();
    expect(await code(save({ need: 90 }, { id }))).toBe('bet_moved');
    const off = (to: string, why: string) =>
      run((tx) => bets.putOff(tx, id, { to, why, by: 'ann', today: later }));
    expect(await code(off('2026-08-01', ' '))).toBe('say_why');
    expect(await code(off(review, 'Too few'))).toBe('bet_day_gone');
    const { definition: was, before } = await shown(id);
    await off('2026-08-01', 'Too few answers');
    const now = await shown(id);
    expect(now).toMatchObject({
      before,
      put: [{ from: review, to: '2026-08-01', why: 'Too few answers' }],
    });
    expect(now.definition).toEqual({ ...was, review: '2026-08-01' });
    await drop();
  });

  it('an agent proposes and waits; what was declined does not come back', async () => {
    const propose = (text: string) =>
      run((tx) =>
        bets.propose(
          tx,
          { goal, definition: definition({ text }) as never, seen: [{ text: 'Two went quiet' }] },
          { agent: 'bob', today: start },
        ),
      );
    const first = (await propose('One')) as { id: string };
    expect(await shown(first.id, start)).toMatchObject({
      state: 'asked',
      started: null,
      before: { value: 40, cases: 20 },
      since: null,
      seen: [{ text: 'Two went quiet' }],
    });
    expect(await propose('One')).toHaveProperty('no');
    // Corrected by a person before it begins.
    await save({ text: 'One', need: 95 }, { id: first.id }, false);
    await run((tx) => bets.begin(tx, first.id, start));
    expect(await code(run((tx) => bets.begin(tx, first.id, start)))).toBe('bet_moved');
    expect(await shown(first.id, start)).toMatchObject({
      state: 'running',
      started: start,
      definition: { need: 95 },
    });
    const two = (await propose('Two')) as { id: string };
    await run((tx) => bets.refuse(tx, two.id));
    expect(await propose('two ')).toHaveProperty('no');
    for (const t of ['A', 'B', 'C']) expect(await propose(t)).toHaveProperty('id');
    expect(await propose('D')).toHaveProperty('no');
    await drop();
  });

  it('without records, a person writes both figures and how often it was done', async () => {
    const { id } = await save({
      count: null,
      from: { value: 20, cases: 10 },
      did: { text: 'Calls', target: 12 },
    });
    await run((tx) => bets.write(tx, id, { did: 12, since: { value: 60, cases: 12 } }));
    expect(await shown(id)).toMatchObject({
      before: { value: 20 },
      since: { value: 60, cases: 12 },
      hands: { did: 12 },
      judged: { proposed: 'yes' },
    });
    const counted = await save();
    expect(
      await code(run((tx) => bets.write(tx, counted.id, { since: { value: 99, cases: 99 } }))),
    ).toBe('goal_counted');
    await drop();
  });

  it('what is seen outside keeps where it comes from, and leads to a bet', async () => {
    const sign = (more: object = {}) =>
      run((tx) =>
        reviews.note(
          tx,
          {
            goal,
            kind: 'lost',
            text: 'A hotel chose another',
            source: 'Its e-mail',
            ...more,
          } as never,
          { by: ann, today: start },
        ),
      );
    expect(await code(sign({ source: '' }))).toBe('bad_request');
    const { id } = await sign();
    const bet = await save();
    await run((tx) => reviews.used(tx, id, bet.id));
    expect(await run((tx) => reviews.sign(tx, id))).toMatchObject({
      kind: 'lost',
      bet: bet.id,
      by: ann,
    });
    await run((tx) =>
      reviews.finish(
        tx,
        { place, text: 'We go on.' },
        { by: 'ann', today: start, figures: { goals: 1 } },
      ),
    );
    expect(await run((tx) => reviews.reviews(tx))).toMatchObject([
      { place, text: 'We go on.', figures: { goals: 1 } },
    ]);
    await drop();
  });

  it('a table that goes: one cannot know, and can still say so', async () => {
    const spare = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: spare,
        name: 'Spare',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'date', key: 'day', label: 'Day' },
        ],
      },
    ]);
    const { id } = await save({ count: { model: spare, since: 'day' }, need: 5, unit: '' });
    await write([{ kind: 'model.delete', model: spare }]);
    expect(await shown(id)).toMatchObject({ lost: true, judged: { allowed: ['early', 'cant'] } });
    await close(id, { verdict: 'cant', decision: 'stop' });
    // The goal goes; what was learned stays.
    const under = await save();
    await run((tx) => goals.remove(tx, goal));
    expect(await code(shown(under.id))).toBe('bet_unknown');
    expect(await shown(id)).toMatchObject({
      goal: null,
      goalText: 'Six orders',
      closed: { verdict: 'cant' },
    });
  });

  it('nothing of it is seen from another space', async () => {
    expect(await inSpace(db, randomUUID(), (tx) => bets.bets(tx))).toEqual([]);
    expect(await inSpace(db, randomUUID(), (tx) => reviews.reviews(tx))).toEqual([]);
  });
});
