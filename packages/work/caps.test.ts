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
import { createWork, type Signal, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('as many works a month as was said', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  const signals: Signal[] = [];
  let test: TestDatabase;
  let db: Database;
  const agents: Record<string, string> = {};
  const work = createWork({
    base: createBase(),
    actions: [],
    tell: (_tx, s) => void signals.push(s),
  });
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const take = async () => (await inSystem(db, (tx) => work.claim(tx, owner)))?.run;
  const tidy = () => inSystem(db, (tx) => work.tidy(tx));
  const ask = (who: string) =>
    here(async (tx) => {
      const { id: talk } = await work.open(tx, {
        by: ada,
        with: [{ kind: 'agent', id: agents[who]! }],
      });
      await work.say(tx, { case: talk, actor: ada, text: 'Hello' });
      return talk;
    });
  const cap = (who: string | null, works: number | null) =>
    here((tx) =>
      work.saveCaps(tx, { zone: 'Europe/Paris', caps: [{ agent: who && agents[who]!, works }] }),
    );
  const done = async (how: 'done' | 'error' | 'limit' = 'done') => {
    const run = (await take())!;
    await here((tx) =>
      work.finish(tx, run.id, {
        how,
        said: 'Hi',
        used: { total: 100 },
        ...(how === 'limit' && { until: new Date(Date.now() + 1000) }),
      }),
    );
    return run;
  };
  const now = async (who: string | null) =>
    (await here((tx) => work.caps(tx))).caps.find((c) => c.agent === (who && agents[who]))!;

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    for (const name of ['Tom', 'Mila'])
      agents[name] = (await here((tx) => work.saveAgent(tx, { owner, definition: { name } }))).id;
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('holds nothing until someone says so, and counts', async () => {
    await ask('Tom');
    await done();
    expect(await now('Tom')).toMatchObject({ works: null, used: 1, tokens: 100, counted: 1 });
    expect(await now(null)).toMatchObject({ works: null, used: 1 });
    expect(await here((tx) => work.capped(tx))).toEqual([]);
  });

  it('lets the last one end, then gives nothing more of that agent, and says it once', async () => {
    await cap('Tom', 2);
    await ask('Tom');
    await ask('Tom');
    const last = (await take())!;
    // Counted as soon as it begins: another machine gets nothing.
    expect(await take()).toBeUndefined();
    await here((tx) => work.finish(tx, last.id, { how: 'done', said: 'Hi' }));
    const said = () => signals.filter((s) => s.kind === 'capped');
    expect(said()).toEqual([{ kind: 'capped', agent: agents.Tom, works: 2 }]);
    expect(await take()).toBeUndefined();
    expect(await here((tx) => work.capped(tx))).toEqual([agents.Tom]);
    expect((await here((tx) => work.caps(tx))).held).toBe(1);
    // Its machine is not woken for nothing; someone comes back when the month begins.
    const left = await tidy();
    expect(left.ready).toEqual([]);
    expect(left.next!.getTime()).toBeLessThanOrEqual(
      (await here((tx) => work.caps(tx))).until.getTime(),
    );
    // The others go on.
    await ask('Mila');
    expect((await done()).agent).toBe(agents.Mila);
    expect(said()).toHaveLength(1);
  });

  it('goes on once more is allowed, and what was stopped by the subscription is not counted', async () => {
    await cap('Tom', 3);
    expect((await tidy()).ready).toEqual([owner]);
    await done('limit');
    expect((await now('Tom')).used).toBe(2);
    await here((tx) => tx.query('update runs set not_before = null'));
    await done('error');
    expect((await now('Tom')).used).toBe(3);
    expect(await here((tx) => work.capped(tx))).toEqual([agents.Tom]);
  });

  it('begins again with the month', async () => {
    await here((tx) =>
      tx.query(`update passes set ended_at = kete_month('Europe/Paris') - interval '1 minute'`),
    );
    expect((await now('Tom')).used).toBe(0);
    await here((tx) => tx.query('update runs set not_before = null'));
    expect((await done()).agent).toBe(agents.Tom);
    await cap('Tom', null);
  });

  it('holds all of them together, and a call too', async () => {
    await cap(null, 0);
    await ask('Mila');
    const talk = await ask('Tom');
    expect(await take()).toBeUndefined();
    await expect(here((tx) => work.startCall(tx, talk, ada.id))).rejects.toMatchObject({
      code: 'capped',
    });
    expect((await here((tx) => work.capped(tx))).sort()).toEqual(Object.values(agents).sort());
    await expect(
      here((tx) => work.saveCaps(tx, { zone: 'Nowhere', caps: [] })),
    ).rejects.toMatchObject({ code: 'bad_request' });
    await cap(null, null);
    expect(await take()).toBeDefined();
  });
});
