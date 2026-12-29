import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase, Fields } from '@kete/base';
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
import { type Ask, createTools, createWork, type Run, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe.skipIf(!url)('another version of what an agent made', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let jean: { kind: 'person'; id: string };
  let matter: string;
  const base = createBase();
  const work = createWork({
    base,
    actions: [
      { name: 'send', title: 'Sends', fields: Fields.parse([text('to'), text('body')]) },
      { name: 'print', title: 'Prints', fields: Fields.parse([text('body')]) },
    ],
  });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const claim = () => inSystem(db, (tx) => work.claim(tx, jean.id));
  const take = async () => (await claim())!.run;
  const told = (run: Run) =>
    here(async (tx) =>
      tools.instructions(tx, await work.current(tx, run.id), '2027-01-01', 'French'),
    );
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const send = (run: Run, body: string, to = 'a@b.c') => call(run, 'act_send', { to, body });
  const asks = (state: Ask['state'] = 'open') => here((tx) => work.requests(tx, { state }));
  const answer = (ask: Ask, given: Parameters<typeof work.answer>[4]) =>
    here((tx) => work.answer(tx, ask.id, jean, manage, given));
  const wish = (ask: Ask, words: string) => answer(ask, { do: 'refuse', text: words });
  const end = (run: Run) => call(run, 'publish_result', { summary: 's' });
  const pass = async (body: string) => {
    const run = await take();
    await send(run, body);
    await end(run);
  };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  const setup = (review = false) =>
    here(async (tx) => {
      const { id } = await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Paul' } });
      await work.saveAttribution(tx, {
        definition: {
          name: 'Answer',
          purpose: 'Answer them.',
          holder: { kind: 'agent', id },
          wake: { facts: ['message'] },
          result: { fact: 'answered', fields: [text('summary')], review },
        },
      });
      matter = (await work.openCase(tx, { title: 'Matter', by: jean })).id;
      await work.publish(tx, {
        case: matter,
        name: 'message',
        values: { body: 'Hello' },
        by: { kind: 'system', id: 'door' },
      });
    });
  beforeEach(() => {
    space = randomUUID();
    jean = { kind: 'person', id: `jean-${space.slice(0, 8)}` };
  });

  it('knows what it had made, and each version knows the one before', async () => {
    await setup();
    const run = await take();
    await send(run, 'One');
    await end(run);
    const [first] = await asks();
    expect(first!.body.before).toBeUndefined();
    await wish(first!, 'Shorter');

    const again = await take();
    const words = await told(again);
    expect(words).toContain('What they want changed: Shorter');
    expect(words).toContain('What you had made: {"to":"a@b.c","body":"One"}');
    expect(JSON.parse((await call(again, 'read_case')).text)).toMatchObject({
      answer_from_a_person: { answer: 'Shorter' },
      what_you_had_made: { body: 'One' },
    });
    await send(again, 'Two');
    await end(again);
    const [second] = await asks();
    expect(second!.body.before).toEqual({
      id: first!.id,
      version: 1,
      wish: 'Shorter',
      values: { to: 'a@b.c', body: 'One' },
    });
    // The first leads to the second.
    const old = await here((tx) => work.request(tx, first!.id));
    expect(old.answer).toMatchObject({ do: 'refuse', text: 'Shorter', next: second!.id });

    await wish(second!, 'Warmer');
    await pass('Three');
    const [third] = await asks();
    expect(third!.body.before).toMatchObject({ id: second!.id, version: 2, wish: 'Warmer' });
    await answer(third!, { do: 'accept' });
    const states = (await here((tx) => work.story(tx, matter))).actions.map((a) => a.state);
    expect([...states].sort()).toEqual(['ready', 'refused', 'refused']);
  });

  it('comes back even when nothing moved, or when it goes back to an older version', async () => {
    await setup();
    await pass('One');
    await wish((await asks())[0]!, 'Shorter');
    const again = await take();
    await send(again, 'One');
    // Said twice in the same pass, it is one act.
    await send(again, 'One');
    expect(await asks()).toHaveLength(1);
    await end(again);
    await wish((await asks())[0]!, 'Otherwise');
    await pass('Two');
    await wish((await asks())[0]!, 'As before');
    await pass('One');
    expect((await asks())[0]!.body.before).toMatchObject({ version: 3, wish: 'As before' });
  });

  it('asks no other thing twice, nor takes it for a new version', async () => {
    await setup();
    const run = await take();
    await send(run, 'One');
    await call(run, 'act_print', { body: 'Label' });
    await end(run);
    const [print, first] = await asks();
    expect(print!.body.action).toBe('print');
    await wish(first!, 'Shorter');
    const again = await take();
    await call(again, 'act_print', { body: 'Label' });
    expect((await asks()).map((a) => a.id)).toEqual([print!.id]);
    await call(again, 'act_print', { body: 'Another' });
    expect((await asks())[0]!.body.before).toBeUndefined();
    await send(again, 'Two');
    await send(again, 'For another', 'x@y.z');
    const [other, second] = await asks();
    expect(second!.body.before).toMatchObject({ version: 1 });
    // One version follows another: the next message is something else.
    expect(other!.body.before).toBeUndefined();
  });

  it('is not called again by a plain no', async () => {
    await setup();
    const run = await take();
    await send(run, 'One');
    await end(run);
    await answer((await asks())[0]!, { do: 'refuse' });
    expect(await claim()).toBeNull();
  });

  it('still knows what to change after it asked a question', async () => {
    await setup();
    await pass('One');
    await wish((await asks())[0]!, 'Give the price');
    await call(await take(), 'ask_person', { question: 'Which price?' });
    await answer((await asks())[0]!, { do: 'reply', text: 'Ten' });
    const last = await take();
    const words = await told(last);
    expect(words).toContain('Answer: Ten');
    expect(words).toContain('What they want changed: Give the price');
    await send(last, 'Ten');
    expect((await asks())[0]!.body.before).toMatchObject({ version: 1, wish: 'Give the price' });
  });

  it('does the same for a result one reads again, and for a change of the base', async () => {
    await setup(true);
    await end(await take());
    const [result] = await asks();
    await wish(result!, 'Say more');
    const again = await take();
    await call(again, 'propose_model', {
      name: 'Orders',
      reason: 'To keep them',
      add: [{ kind: 'text', key: 'title', label: 'Title', required: true }],
    });
    const [change] = await asks();
    expect(change!.kind).toBe('change');
    // On its way to a new result, the change is not a version of it.
    expect(change!.body.before).toBeUndefined();
    await call(again, 'publish_result', { summary: 'more' });
    expect((await asks())[0]!.body.before).toMatchObject({ version: 1, values: { summary: 's' } });

    await wish(change!, 'Call it Sales');
    const last = await take();
    expect(await told(last)).toContain('"name":"Orders"');
    await call(last, 'propose_model', {
      name: 'Sales',
      reason: 'To keep them',
      add: [{ kind: 'text', key: 'title', label: 'Title', required: true }],
    });
    const next = (await asks()).find((a) => a.kind === 'change')!;
    expect(next.body.before).toMatchObject({
      version: 1,
      wish: 'Call it Sales',
      effects: [{ on: 'model', after: { name: 'Orders' } }],
    });
  });
});
