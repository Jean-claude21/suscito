import { randomUUID } from 'node:crypto';
import { BASE_MIGRATIONS, createBase } from '@kete/base';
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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTools, createWork, type Run, type Signal, WORK_MIGRATIONS } from './index.ts';
import { isShown, ONE_IN } from './trust.ts';

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe('one work in so many is still shown', () => {
  it('draws the same for the same work, and about as many as said', () => {
    const ids = Array.from({ length: 4000 }, () => randomUUID());
    const shown = ids.filter(isShown).length;
    expect(shown).toBeGreaterThan((4000 / ONE_IN) * 0.8);
    expect(shown).toBeLessThan((4000 / ONE_IN) * 1.2);
    expect(isShown(ids[0]!)).toBe(isShown(ids[0]!));
  });
});

describe.skipIf(!url)('an agent that is no longer corrected', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  const all = { level: 'manage' } as const;
  const signals: Signal[] = [];
  let test: TestDatabase;
  let db: Database;
  let job: string;
  let price: string;
  let tom: string;
  let fills: string;
  const work = createWork({
    base: createBase(),
    actions: [],
    tell: (_tx, s) => void signals.push(s),
  });
  const base = createBase({ onChange: work.recordsMoved });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const take = async () => (await inSystem(db, (tx) => work.claim(tx, owner)))?.run;
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const write = (ops: unknown[]) =>
    here((tx) => base.write(tx, all, { actor: ada, via: 'app', ops } as never));
  const trust = async () => (await here((tx) => work.trusts(tx)))[0];
  const offers = async () =>
    (await here((tx) => work.requests(tx, { state: 'open' }))).filter((r) => r.kind === 'trust');
  const answer = (id: string, given: { do: 'accept' | 'refuse'; text?: string }) =>
    here((tx) => work.answer(tx, id, ada, all, given));
  const define = (more: Record<string, unknown> = {}, id?: string) =>
    here((tx) =>
      work.saveAttribution(tx, {
        ...(id && { id }),
        definition: {
          name: 'Fill the job',
          purpose: 'Fill it.',
          holder: { kind: 'agent', id: tom },
          wake: { start: { on: 'record', model: job, change: 'created' } },
          result: { fact: 'filled', fields: [text('said')], review: true },
          ...more,
        } as never,
      }),
    );
  /** One work, up to what waits for a person. */
  const done = async () => {
    const made = await write([{ kind: 'record.create', model: job, values: { title: 'A job' } }]);
    const record = made.effects[0]!.id;
    const run = (await take())!;
    await call(run, 'save_record', { record, values: { note: 'Seen' }, reason: 'To fill it' });
    await call(run, 'publish_result', { said: 'done' });
    await here((tx) => work.finish(tx, run.id, { how: 'done' }));
    const asked = (await here((tx) => work.requests(tx, { state: 'open', case: run.case }))).filter(
      (r) => r.kind !== 'trust',
    );
    return { record, run, asked };
  };
  const looked = async (as: 'accept' | 'refuse' = 'accept') => {
    const one = await done();
    for (const { id, kind } of one.asked)
      await answer(id, { do: kind === 'change' ? as : 'accept' });
    return one;
  };
  const times = async (n: number, as?: 'accept' | 'refuse') => {
    for (let i = 0; i < n; i++) await looked(as);
  };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const made = await write([
      {
        kind: 'model.create',
        name: 'Job',
        fields: [text('title'), { kind: 'text', key: 'note', label: 'Note' }],
      },
      { kind: 'model.create', name: 'Price', fields: [text('title')] },
    ]);
    [job, price] = made.effects.filter((e) => e.on === 'model').map((e) => e.id) as [
      string,
      string,
    ];
    const access = { level: 'propose', models: { [price]: { write: false } } } as const;
    tom = (await here((tx) => work.saveAgent(tx, { owner, definition: { name: 'Tom', access } })))
      .id;
    fills = (await define()).id;
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('is proposed to go alone after ten works looked at, not before', async () => {
    const { asked } = await done();
    expect(asked.map((r) => r.kind).sort()).toEqual(['change', 'result']);
    // Nobody looked at that one.
    expect(await trust()).toMatchObject({ state: 'asks', seen: 0, opens: ['result', 'change'] });
    await times(8);
    await looked('refuse');
    expect(await trust()).toMatchObject({ state: 'asks', seen: 9, corrected: 1 });
    expect(await offers()).toEqual([]);
    await looked();
    expect(await offers()).toMatchObject([
      { person: owner, body: { attribution: fills, name: 'Tom', seen: 10, corrected: 1 } },
    ]);
    // Until someone says yes, it asks.
    expect((await looked()).asked).toHaveLength(2);
    expect(await offers()).toHaveLength(1);
  });

  it('waits for ten more when a person says no', async () => {
    await answer((await offers())[0]!.id, { do: 'refuse' });
    expect(await trust()).toMatchObject({ state: 'asks', seen: 0 });
    await times(9);
    expect(await offers()).toEqual([]);
    await looked();
    expect(await offers()).toHaveLength(1);
  });

  it('goes alone once a person agrees, and one in five is still shown', async () => {
    // Asked before, held by the limit of the month for instance, and done after.
    const late = (await write([{ kind: 'record.create', model: job, values: { title: 'Held' } }]))
      .effects[0]!.id;
    await answer((await offers())[0]!.id, { do: 'accept' });
    expect(await trust()).toMatchObject({ state: 'alone', by: ada, seen: 0 });
    const held = (await take())!;
    await call(held, 'save_record', { record: late, values: { note: 'Seen' }, reason: 'It is' });
    await end(held);
    for (const r of await here((tx) => work.requests(tx, { state: 'open', case: held.case })))
      await answer(r.id, { do: 'accept' });
    await write([{ kind: 'record.update', record: late, values: { title: 'Looked at' } }]);
    expect(await trust()).toMatchObject({ state: 'alone', seen: 1, corrected: 0 });
    const seen = new Set<boolean>();
    for (let i = 0; i < 60 && seen.size < 2; i++) {
      const { run, asked, record } = await done();
      const shown = isShown(run.id);
      seen.add(shown);
      expect(asked).toHaveLength(shown ? 2 : 0);
      if (shown) expect(asked.every((r) => r.body.shown)).toBe(true);
      const { values } = await here((tx) => base.get(tx, all, record));
      expect(values.note).toBe(shown ? undefined : 'Seen');
      for (const r of asked) await answer(r.id, { do: 'accept' });
    }
    expect(seen.size).toBe(2);
  });

  it('opens nothing that was closed to it', async () => {
    let one = await start();
    while (isShown(one.id)) one = await start();
    const now = await here((tx) => work.current(tx, one.id));
    expect(now.access).toMatchObject({ level: 'write', models: { [price]: { write: false } } });
    const input = { model: price, values: { title: 'New' }, reason: 'To add it' };
    await expect(call(one, 'save_record', input)).rejects.toEqual(coded('not_allowed'));
    await end(one);
  });
  const start = async () => {
    await write([{ kind: 'record.create', model: job, values: { title: 'Another' } }]);
    return (await take())!;
  };
  const end = async (run: Run) => {
    await call(run, 'publish_result', { said: 'done' });
    await here((tx) => work.finish(tx, run.id, { how: 'done' }));
  };

  it('asks again by itself when two of its works are corrected', async () => {
    const wrong = async () => {
      let one = await done();
      while (one.asked.length) {
        for (const r of one.asked) await answer(r.id, { do: 'accept' });
        one = await done();
      }
      await write([{ kind: 'record.update', record: one.record, values: { note: 'Not that' } }]);
    };
    await wrong();
    expect(await trust()).toMatchObject({ state: 'alone', corrected: 1 });
    expect(signals.filter((s) => s.kind === 'asks_again')).toEqual([]);
    await wrong();
    expect(await trust()).toMatchObject({ state: 'asks', seen: 0 });
    expect(signals.filter((s) => s.kind === 'asks_again')).toEqual([
      { kind: 'asks_again', attribution: fills, agent: tom, owner },
    ]);
    expect((await done()).asked).toHaveLength(2);
  });

  // Twenty works one after the other: longer than the usual limit on a busy machine.
  it('starts from nothing when what it does changes, and is taken back by hand', async () => {
    let step = 0;
    const eye = setInterval(() => {
      void inSystem(db, (tx) =>
        tx.query(`select state, wait_event_type, wait_event, now() - query_start as for,
          pg_blocking_pids(pid) as by, left(query, 1500) as query
          from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`),
      ).then(({ rows }) => process.stderr.write(`EYE ${++step} ${JSON.stringify(rows)}\n`));
    }, 7000);
    setTimeout(() => clearInterval(eye), 30_000);
    await times(10);
    const [offer] = await offers();
    await define({ purpose: 'Fill it well.' }, fills);
    expect(await offers()).toEqual([]);
    await expect(answer(offer!.id, { do: 'accept' })).rejects.toEqual(coded('outdated'));
    expect(await trust()).toMatchObject({ state: 'asks', seen: 0 });
    // Another name is the same work.
    await times(1);
    await define({ purpose: 'Fill it well.', name: 'Fill' }, fills);
    expect(await trust()).toMatchObject({ seen: 1 });
    await times(9);
    await answer((await offers())[0]!.id, { do: 'accept' });
    await here((tx) => work.askAgain(tx, fills, ada));
    expect(await trust()).toMatchObject({ state: 'asks', seen: 0 });
    await expect(here((tx) => work.askAgain(tx, fills, ada))).rejects.toEqual(coded('outdated'));
  }, 60_000);
});
