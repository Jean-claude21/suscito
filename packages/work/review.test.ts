import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase } from '@kete/base';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  inSystem,
  runMigrations,
  type Scoped,
} from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTools, createWork, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const used = { total: 1000, input: 900, output: 100 };

describe.skipIf(!url)('review', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let jean: { kind: 'person'; id: string };
  let nora: string;
  let attribution: string;
  const base = createBase();
  const work = createWork({ base });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const system = <T>(f: (tx: Scoped) => Promise<T>) => inSystem(db, f);

  const open = async (title: string) => {
    const { id } = await here((tx) => work.openCase(tx, { title, by: jean }));
    await here((tx) =>
      work.publish(tx, {
        case: id,
        name: 'message',
        values: {},
        by: { kind: 'system', id: 'door' },
        outside: true,
      }),
    );
    return id;
  };
  const claim = async () => {
    await system((tx) => tx.query(`update runs set not_before = null where owner = $1`, [jean.id]));
    return (await system((tx) => work.claim(tx, jean.id)))!.run;
  };
  /** Takes the next work, and does it in so many seconds. */
  const pass = async (seconds: number, end: Parameters<typeof work.finish>[2], gives = true) => {
    const run = await claim();
    await system((tx) =>
      tx.query(`update runs set started_at = now() - make_interval(secs => $2) where id = $1`, [
        run.id,
        seconds,
      ]),
    );
    if (gives)
      await here(async (tx) =>
        tools.call(tx, await work.current(tx, run.id), 'publish_result', { said: 'x' }),
      );
    await here((tx) => work.finish(tx, run.id, end));
    return run;
  };
  const read = async (more: object = {}) =>
    (await here((tx) => work.review(tx, { agent: nora, ...more })))[0]!;

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  beforeEach(async () => {
    space = randomUUID();
    jean = { kind: 'person', id: `jean-${space.slice(0, 8)}` };
    await here(async (tx) => {
      nora = (await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Nora' } })).id;
      ({ id: attribution } = await work.saveAttribution(tx, {
        definition: {
          name: 'Say',
          purpose: 'Say it.',
          holder: { kind: 'agent', id: nora },
          wake: { facts: ['message'] },
          result: {
            fact: 'told',
            fields: [{ kind: 'text', key: 'said', label: 'Said' }],
            review: true,
          },
        },
      }));
    });
  });

  it('counts each pass once: how long, how it ended, what it consumed', async () => {
    for (const n of [1, 2, 3]) await open(`Matter ${n}`);
    await pass(10, { how: 'done', program: 'one', used });
    const twice = await pass(20, { how: 'done', used });
    // Said again by a machine that did not hear the answer.
    await here((tx) => work.finish(tx, twice.id, { how: 'done', used }));
    await pass(600, { how: 'done' });
    // A limit is a wait. Then it gives nothing, falls, and works at last.
    await open('Hard');
    await pass(1, { how: 'limit' }, false);
    await pass(2, { how: 'done' }, false);
    await pass(3, { how: 'error', problem: 'boom', used }, false);
    await pass(30, { how: 'done' });

    const nora = await read();
    expect(nora).toMatchObject({ passes: 6, failed: 2, median: 25, tokens: 3000, counted: 3 });
    expect(nora.failures.map((f) => [f.problem, f.title])).toEqual([
      ['agent_error', 'Hard'],
      ['no_result', 'Hard'],
    ]);
    expect(nora.parts).toMatchObject([{ attribution, passes: 6, failed: 2 }]);
    expect(nora.days).toHaveLength(30);
    expect(nora.days.at(-1)).toMatchObject({ done: 4, failed: 2 });
  });

  it('counts a machine that went silent, and what people decided', async () => {
    await open('Lost');
    const run = await claim();
    await system((tx) =>
      tx.query(`update runs set lease_until = now() - interval '1 second' where id = $1`, [run.id]),
    );
    await here((tx) => work.lose(tx, run.id));
    await pass(5, { how: 'done' });
    await open('Other');
    await pass(5, { how: 'done' });
    const [first, second] = await here((tx) => work.requests(tx, { state: 'open' }));
    await here((tx) => work.answer(tx, first!.id, jean, manage, { do: 'accept' }));
    await here((tx) => work.answer(tx, second!.id, jean, manage, { do: 'refuse', text: 'No' }));
    const nora = await read();
    expect(nora).toMatchObject({ failed: 1, accepted: 1, refused: 1 });
    expect(nora.failures[0]!.problem).toBe('machine_silent');
    expect(nora.counted).toBe(0);
  });

  it('has the days of who reads, and stays in its space', async () => {
    await open('One');
    const run = await pass(5, { how: 'done' });
    // Eleven at night in London, yesterday: already today in Paris.
    await system((tx) =>
      tx.query(
        `update passes set ended_at = (date_trunc('day', now() at time zone 'Europe/London') at time zone 'Europe/London') - interval '30 minutes'
         where run_id = $1`,
        [run.id],
      ),
    );
    const day = async (zone: string, back: number) =>
      (await read({ zone, days: 7 })).days.at(-back)!;
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit' }).format(),
    );
    expect((await day('Europe/London', 2)).done).toBe(1);
    // After eleven there, Paris is one day further.
    expect((await day('Europe/Paris', hour >= 23 ? 2 : 1)).done).toBe(1);
    await expect(read({ zone: 'Nowhere/Else' })).rejects.toMatchObject({ code: 'bad_request' });
    space = randomUUID();
    expect(await here((tx) => work.review(tx, {}))).toEqual([]);
  });
});
