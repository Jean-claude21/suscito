import { randomUUID } from 'node:crypto';
import { BASE_MIGRATIONS, createBase, Fields } from '@kete/base';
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

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe.skipIf(!url)('trials', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  const signals: Signal[] = [];
  let test: TestDatabase;
  let db: Database;
  let person: string;
  let reads: string;
  let sends: string;
  const work = createWork({
    base: createBase(),
    actions: [
      { name: 'send', title: 'Sends a message', fields: Fields.parse([text('to'), text('body')]) },
    ],
    tell: (_tx, s) => void signals.push(s),
  });
  const base = createBase({ onChange: work.recordsMoved });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const take = async () => {
    const taken = await inSystem(db, (tx) => work.claim(tx, owner));
    return taken!.run;
  };
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const story = (id: string) => here((tx) => work.story(tx, id));
  const records = () => here((tx) => base.count(tx, { level: 'manage' }, { model: person }));
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
  const message = { from: 'Zoe <zoe@example.org>', subject: 'A quote', text: 'Where is it?' };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    await here(async (tx) => {
      const made = await base.write(
        tx,
        { level: 'manage' },
        {
          actor: ada,
          via: 'app',
          ops: [{ kind: 'model.create', name: 'Person', fields: [text('title')] }],
        },
      );
      person = made.effects[0]!.id;
      const nora = await work.saveAgent(tx, { owner, definition: { name: 'Nora' } });
      const paul = await work.saveAgent(tx, {
        owner,
        definition: { name: 'Paul', access: { level: 'propose' }, rights: { send: 'alone' } },
      });
      const link = { kind: 'link', key: 'who', label: 'Who', model: person } as const;
      // Not in service yet.
      reads = (
        await work.saveAttribution(tx, {
          enabled: false,
          definition: {
            name: 'Understand',
            purpose: 'Say what is asked.',
            holder: { kind: 'agent', id: nora.id },
            wake: { facts: ['message'] },
            result: { fact: 'need', fields: [text('what'), link] },
          },
        })
      ).id;
      sends = (
        await work.saveAttribution(tx, {
          definition: {
            name: 'Answer',
            purpose: 'Answer them.',
            holder: { kind: 'agent', id: paul.id },
            wake: { facts: ['need'] },
            result: { fact: 'answered', fields: [text('said')], review: true },
          },
        })
      ).id;
      await work.saveAttribution(tx, {
        definition: {
          name: 'Welcome',
          purpose: 'Greet.',
          holder: { kind: 'agent', id: nora.id },
          wake: { start: { on: 'record', model: person } },
          result: { fact: 'greeted', fields: [text('said')] },
        },
      });
    });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('tries what is not in service, to the end, and nothing leaves nor stays', async () => {
    const real = await here(async (tx) => {
      const held = await work.openCase(tx, { title: 'A quote', by: ada });
      await work.publish(tx, {
        case: held.id,
        name: 'message',
        values: message,
        by: ada,
        outside: true,
      });
      return held.id;
    });
    expect((await here((tx) => work.examples(tx, reads))).map((c) => c.id)).toEqual([real]);
    signals.length = 0;
    const id = await here((tx) => work.tryOut(tx, reads, ada, { case: real }));

    // The first agent writes a record, that only the trial knows of.
    const first = await take();
    expect(first.case).toBe(id);
    const saved = JSON.parse(
      (await call(first, 'save_record', { model: person, values: { title: 'Zoe' } })).text,
    );
    expect(saved.state).toBe('saved');
    const again = await call(first, 'search_records', { text: 'zoe' });
    expect(again.text).toContain(saved.record);
    expect(await records()).toBe(0);
    expect((await call(first, 'come_back', { at: tomorrow, why: 'To look' })).text).toMatch(
      /trial/,
    );
    // It names in its result a record that is nowhere else.
    expect(
      (await call(first, 'publish_result', { what: 'a quote', who: saved.record })).text,
    ).toMatch(/^Accepted/);

    // The next one finds it there, proposes a change, and sends.
    const second = await take();
    const found = await call(second, 'read_record', { record: saved.record });
    expect(found.text).toContain('Zoe');
    const change = { record: saved.record, values: { title: 'Zoe Martin' } };
    expect((await call(second, 'save_record', change)).text).toMatch(/a person will decide/);
    // As for real, what waits for a person is not written.
    expect((await call(second, 'read_record', { record: saved.record })).text).not.toMatch(
      /Martin/,
    );
    const mail = { to: 'zoe@example.org', body: 'Here' };
    expect((await call(second, 'act_send', mail)).text).toMatch(/being done/);
    expect((await call(second, 'act_send', mail)).text).toMatch(/already/);
    await call(second, 'publish_result', { said: 'sent' });

    const told = await story(id);
    expect(told.tried.map((t) => [t.kind, t.asks])).toEqual([
      ['change', false],
      ['later', false],
      ['change', true],
      ['action', false],
    ]);
    expect(told.facts.map((f) => f.name)).toEqual(['message', 'need', 'send_done']);
    expect(told.actions).toEqual([]);
    // One reads the result again: who launched the trial, and not the owner of the agent.
    expect(told.requests).toMatchObject([{ kind: 'result', person: 'ada', trial: true }]);
    expect(await records()).toBe(0);
    expect((await here((tx) => base.history(tx, { level: 'manage' }))).changes).toHaveLength(1);
    expect(signals.some((s) => s.kind === 'action.ready' || s.kind === 'news')).toBe(false);
    expect((await here((tx) => work.cases(tx))).map((c) => c.id)).toEqual([real]);
    expect((await here((tx) => work.recent(tx))).every((f) => f.case === real)).toBe(true);

    // The rule is changed: the same is tried again, from what was given only.
    const next = await here((tx) => work.tryOut(tx, reads, ada, { case: id }));
    expect((await story(next)).facts).toMatchObject([{ name: 'message', values: message }]);
    expect(
      (await here((tx) => work.cases(tx, { kind: 'trial', tries: reads }))).map((c) => c.id),
    ).toEqual([next, id]);
    await here((tx) => work.setCase(tx, next, { state: 'closed' }));
  });

  it('begins from an example or a record, and refuses what cannot begin it', async () => {
    const tryIt = (id: string, given: object) => here((tx) => work.tryOut(tx, id, ada, given));
    await expect(tryIt(reads, {})).rejects.toEqual(coded('nothing_to_try'));
    await expect(tryIt(reads, { facts: [{ name: 'need', values: {} }] })).rejects.toEqual(
      coded('fact_unknown'),
    );
    await expect(
      tryIt(reads, { facts: [{ name: 'message', values: { from: 'a' } }] }),
    ).rejects.toMatchObject({ status: 400 });
    const one = await tryIt(reads, { facts: [{ name: 'message', values: message }] });
    expect((await story(one)).case).toMatchObject({
      title: 'A quote',
      kind: 'trial',
      tries: reads,
    });

    const made = await here((tx) =>
      base.write(
        tx,
        { level: 'manage' },
        {
          actor: ada,
          via: 'app',
          ops: [{ kind: 'record.create', model: person, values: { title: 'Max' } }],
        },
      ),
    );
    const record = made.effects[0]!.id;
    await expect(tryIt(sends, { record })).rejects.toEqual(coded('record_unknown'));
    const need = { name: 'need', values: { what: 'a table', who: record } };
    const other = await tryIt(sends, { facts: [need] });
    expect((await story(other)).facts).toMatchObject([need]);
    const welcome = (await here((tx) => work.attributions(tx))).find(
      (a) => a.definition.name === 'Welcome',
    )!.id;
    const third = await tryIt(welcome, { record });
    expect((await story(third)).facts).toMatchObject([
      { name: 'record_moved', values: { title: 'Max', record } },
    ]);
  });
});
