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
import { createTools, createWork, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe.skipIf(!url)('what an agent prepared comes with its result', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  let test: TestDatabase;
  let db: Database;
  const models = { ask: '', quote: '', client: '' };
  const work = createWork({ base: createBase(), actions: [], tell: () => {} });
  const base = createBase({ onChange: work.recordsMoved });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const write = (ops: unknown[]) =>
    here((tx) =>
      base.write(tx, { level: 'manage' }, { actor: ada, via: 'app', ops: ops as never }),
    );

  /** One work: it writes these quotes, then gives its result. What a person reads then. */
  const worked = async (quotes: string[], also: Record<string, unknown> = {}) => {
    await write([{ kind: 'record.create', model: models.ask, values: { title: 'A logo' } }]);
    const { run } = (await inSystem(db, (tx) => work.claim(tx, owner)))!;
    const call = async (name: string, input: Record<string, unknown>) =>
      (await here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input))).text;
    const made: string[] = [];
    for (const title of quotes)
      made.push(
        JSON.parse(await call('save_record', { model: models.quote, values: { title } })).record,
      );
    expect(await call('publish_result', { said: 'done', ...also })).toMatch(/^Accepted/);
    await here((tx) => work.finish(tx, run.id, { how: 'done' }));
    const asked = (await here((tx) => work.requests(tx, { state: 'open' }))).find(
      (r) => r.run === run.id,
    )!;
    return { made, values: (asked.body as { values: Record<string, unknown> }).values };
  };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    for (const name of ['ask', 'quote', 'client'] as const)
      models[name] = (
        await write([{ kind: 'model.create', name, fields: [text('title')] }])
      ).effects[0]!.id;
    await here(async (tx) => {
      const tom = await work.saveAgent(tx, { owner, definition: { name: 'Tom' } });
      await work.saveAttribution(tx, {
        definition: {
          name: 'Prepare a quote',
          purpose: 'Prepare it.',
          holder: { kind: 'agent', id: tom.id },
          wake: { start: { on: 'record', model: models.ask, change: 'created' } },
          result: {
            fact: 'prepared',
            fields: [
              text('said'),
              { kind: 'link', key: 'quote', label: 'Quote', model: models.quote },
              { kind: 'link', key: 'client', label: 'Client', model: models.client },
            ],
            review: true,
          },
        },
      });
    });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('joins the one record it wrote, and nothing for what it did not write', async () => {
    const { made, values } = await worked(['One']);
    expect(values).toEqual({ said: 'done', quote: made[0] });
  });
  it('does not choose between two, and keeps what the agent chose', async () => {
    expect((await worked(['One', 'Two'])).values).toEqual({ said: 'done' });
    const { made } = await worked(['Before']);
    expect((await worked(['After'], { quote: made[0] })).values.quote).toBe(made[0]);
  });
});
