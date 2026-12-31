import { randomUUID } from 'node:crypto';
import { BASE_MIGRATIONS, createBase, type Field } from '@kete/base';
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
import { createTools, createWork, type Run, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as Field;

describe.skipIf(!url)('a first skill, born of a correction', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  const all = { level: 'manage' } as const;
  let test: TestDatabase;
  let db: Database;
  let order: string;
  let tom: string;
  const work = createWork({ base: createBase() });
  const base = createBase({ onChange: work.recordsMoved });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const take = async () => (await inSystem(db, (tx) => work.claim(tx, owner)))?.run;
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const done = (run: Run) => here((tx) => work.finish(tx, run.id, { how: 'done' }));
  const write = (op: object) =>
    here((tx) => base.write(tx, all, { actor: ada, via: 'app', ops: [op as never] }));
  /** The agent fills an order, following `skill` if it has one; a person then changes the days. */
  const corrected = async (title: string, days: number, skill?: string) => {
    const made = await write({ kind: 'record.create', model: order, values: { title } });
    const record = made.effects[0]!.id;
    const run = (await take())!;
    if (skill) await call(run, 'open_skill', { skill });
    await call(run, 'save_record', { record, values: { days: 3 } });
    await call(run, 'publish_result', { said: 'done' });
    await done(run);
    await write({ kind: 'record.update', record, values: { days } });
    return run;
  };
  const called = async () => {
    await here((tx) =>
      tx.query(`update runs set not_before = now() where learns is not null and state = 'ready'`),
    );
    return take();
  };
  const told = (run: Run) =>
    here(async (tx) => tools.brief(tx, await work.current(tx, run.id), 'today', 'English'));
  const opened = () => here((tx) => work.requests(tx, { state: 'open' }));
  const held = async () => (await here((tx) => work.agent(tx, tom))).definition.skills;
  const FIRST = {
    name: 'Fill an order',
    about: 'When an order arrives.',
    text: '1. Read the order.\n2. Count 9 days.',
    because: 'The days were too short.',
  };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const fields = [text('title'), { kind: 'number', key: 'days', label: 'Days' }];
    order = (await write({ kind: 'model.create', name: 'Order', fields })).effects[0]!.id;
    await here(async (tx) => {
      await work.saveSkill(tx, { name: 'Greet', about: 'When someone new writes.', text: 'Hello' });
      tom = (await work.saveAgent(tx, { owner, definition: { name: 'Tom' } })).id;
      await work.saveAttribution(tx, {
        definition: {
          name: 'Fill the order',
          purpose: 'Say how many days it takes.',
          holder: { kind: 'agent', id: tom },
          wake: { start: { on: 'record', model: order, change: 'created' } },
          result: { fact: 'filled', fields: [text('said') as never] },
        },
      });
    });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  let asked: string;
  it('is proposed by an agent that followed none, with what was corrected before it', async () => {
    const first = await corrected('Chair', 9);
    const run = (await called())!;
    expect(run.learns).toBe(first.id);
    const names = await here(async (tx) =>
      tools.list(await work.current(tx, run.id)).map((t) => t.name),
    );
    expect(names).toEqual(['read_case', 'propose_skill', 'nothing_to_learn']);
    const words = await told(run);
    expect(words).toContain('Days: you wrote 3; they kept 9');
    expect(words).toContain('Say how many days it takes.');
    expect(words).toContain('- Greet: When someone new writes.');
    expect((await call(run, 'propose_skill', { ...FIRST, name: 'greet' })).refused).toBe(true);
    expect((await call(run, 'propose_skill', FIRST)).refused).toBeFalsy();
    await done(run);
    const [waits, ...more] = await opened();
    expect(more).toEqual([]);
    expect(waits).toMatchObject({ kind: 'skill', person: owner, body: { first: true } });
    asked = waits!.id;
    // Nothing is written before someone says yes.
    expect([(await here((tx) => work.skills(tx))).length, await held()]).toEqual([1, []]);
  });

  it('waits alone: another correction calls nobody while it does', async () => {
    await corrected('Table', 9);
    expect(await called()).toBeUndefined();
  });

  it('declined, it is not proposed again for the same', async () => {
    await here((tx) => work.answer(tx, asked, ada, all, { do: 'refuse', text: 'Only that one' }));
    expect((await here((tx) => work.skills(tx))).length).toBe(1);
    await corrected('Bench', 12);
    const run = (await called())!;
    const words = await told(run);
    expect(words).toContain('The days were too short. They said: Only that one');
    expect(words).toContain('they kept 12');
    expect(words).not.toContain('they kept 9');
    await call(run, 'propose_skill', { ...FIRST, because: 'Twelve days are needed.' });
    await done(run);
    asked = (await opened())[0]!.id;
  });

  it('accepted as they wrote it, its agent alone has it, and what comes next follows it', async () => {
    const taken = { do: 'accept', values: { name: 'Greet' } } as const;
    await expect(here((tx) => work.answer(tx, asked, ada, all, taken))).rejects.toEqual(
      coded('skill_name_taken'),
    );
    const mine = { do: 'accept', values: { text: '1. Count 12 days.' } } as const;
    await here((tx) => work.answer(tx, asked, ada, all, mine));
    const [id] = await held();
    const is = await here((tx) => work.skill(tx, id!));
    expect(is).toMatchObject({
      name: 'Fill an order',
      about: 'When an order arrives.',
      text: '1. Count 12 days.',
      everyone: false,
    });
    const [version] = await here((tx) => work.skillVersions(tx, id!));
    expect(version).toMatchObject({ because: 'Twelve days are needed.', actor: { id: 'ada' } });
    // From then on it is that one which changes.
    await corrected('Stool', 14, 'Fill an order');
    const run = (await called())!;
    expect(await told(run)).toContain('# The skill `Fill an order`');
    const names = await here(async (tx) =>
      tools.list(await work.current(tx, run.id)).map((t) => t.name),
    );
    expect(names).toContain('propose_skill_change');
  });
});
