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
import { createTools, createWork, type Run, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe.skipIf(!url)('lessons', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let jean: { kind: 'person'; id: string };
  let nora: string;
  let paul: string;
  const base = createBase();
  const work = createWork({
    base,
    actions: [{ name: 'send', title: 'Sends', fields: Fields.parse([text('to'), text('body')]) }],
  });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>, viewer?: string) =>
    inSpace(db, space, f, viewer ? { viewer } : undefined);
  const coded = (code: string) => expect.objectContaining({ code });
  const claim = async () => (await inSystem(db, (tx) => work.claim(tx, jean.id)))!.run;
  const told = (run: Run) =>
    here(async (tx) => tools.brief(tx, await work.current(tx, run.id), '2026-01-01', 'English'));
  const call = (run: Run, name: string, input: Record<string, unknown>) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const end = (run: Run) => here((tx) => work.finish(tx, run.id, { how: 'done', said: 'Done' }));
  const talk = async (agent = nora, words = 'Hello') => {
    await here(async (tx) => {
      const { id } = await work.open(tx, { by: jean, with: [{ kind: 'agent', id: agent }] });
      await work.say(tx, { case: id, actor: jean, text: words });
    });
    return claim();
  };
  const open = async () =>
    (await here((tx) => work.requests(tx, { state: 'open' }))).filter((r) => r.kind === 'lesson');
  const answer = (id: string, given: Parameters<typeof work.answer>[4]) =>
    here((tx) => work.answer(tx, id, jean, manage, given));
  const learn = (lesson: string, more: object = {}) => ({
    lesson,
    because: 'Jean said so',
    ...more,
  });
  const kept = (viewer?: string) => here((tx) => work.lessons(tx), viewer);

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
    [nora, paul] = (await here((tx) =>
      Promise.all(
        ['Nora', 'Paul'].map(
          async (name) => (await work.saveAgent(tx, { owner: jean.id, definition: { name } })).id,
        ),
      ),
    )) as [string, string];
  });

  it('keeps nothing without a person, then tells the agent everywhere, and no other', async () => {
    const run = await talk();
    expect((await call(run, 'propose_lesson', learn('Write short.'))).refused).toBeFalsy();
    expect(await kept()).toEqual([]);
    expect(await told(run)).not.toContain('Write short.');
    const [ask] = await open();
    expect(ask).toMatchObject({ person: jean.id, body: { title: 'Write short.', for: 'me' } });
    await answer(ask!.id, { do: 'accept', values: { text: 'Write very short.' } });
    expect(await kept(jean.id)).toMatchObject([
      { agent: nora, text: 'Write very short.', because: 'Jean said so', decidedBy: jean },
    ]);
    // Who is not in the talk reads the lesson, not where it was said.
    expect((await kept('someone-else'))[0]).toMatchObject({ because: null, caseTitle: null });
    await end(run);
    const next = await talk();
    expect(await told(next)).toContain('Write very short.');
    await end(next);
    const other = await talk(paul);
    expect(await told(other)).not.toContain('Write very short.');
  });

  it('is for everyone when a person says so, and takes the place of what it corrects', async () => {
    const id = await here((tx) =>
      work.saveLesson(tx, jean, { text: 'Closed on Monday.', agent: null }),
    );
    const run = await talk(paul);
    const marked = /\[(\w{8})\] Closed on Monday/.exec(await told(run))![1];
    await call(run, 'propose_lesson', learn('Closed on Tuesday.', { instead_of: `[${marked}]` }));
    const [ask] = await open();
    expect(ask!.body).toMatchObject({ before: 'Closed on Monday.', for: 'everyone' });
    await answer(ask!.id, { do: 'accept' });
    expect((await kept()).map((l) => l.text)).toEqual(['Closed on Tuesday.']);
    await end(run);
    expect(await told(await talk(nora))).toContain('Closed on Tuesday.');
    await expect(here((tx) => work.forget(tx, id, jean))).rejects.toEqual(coded('lesson_unknown'));
  });

  it('stays short, and does not insist', async () => {
    const run = await talk();
    await call(run, 'propose_lesson', learn('One.'));
    expect((await call(run, 'propose_lesson', learn('Two.'))).text).toMatch(/already proposed one/);
    await answer((await open())[0]!.id, { do: 'refuse' });
    await end(run);
    const next = await talk();
    expect((await call(next, 'propose_lesson', learn(' one. '))).text).toMatch(/declined/);
    expect(
      (await call(next, 'propose_lesson', learn('X.', { instead_of: '12345678' }))).refused,
    ).toBe(true);
    await end(next);
    for (let i = 0; i < 5; i++) {
      const more = await talk();
      expect((await call(more, 'propose_lesson', learn(`More ${i}.`))).refused).toBeFalsy();
      await end(more);
    }
    const last = await talk();
    expect((await call(last, 'propose_lesson', learn('Too much.'))).text).toMatch(/Enough/);

    const save = (said: string, agent: string | null = nora) =>
      here((tx) => work.saveLesson(tx, jean, { text: said, agent }));
    for (let i = 0; i < 40; i++) await save(`Kept ${i}.`);
    await expect(save('One more.')).rejects.toEqual(coded('too_many_lessons'));
    await expect(save('kept 1.')).rejects.toEqual(coded('lesson_known'));
    expect(await kept()).toHaveLength(40);
  });

  it('says when something came from outside, and shows a correction once', async () => {
    await here((tx) =>
      work.saveAttribution(tx, {
        definition: {
          name: 'Answer',
          purpose: 'Answer them.',
          holder: { kind: 'agent', id: nora },
          wake: { facts: ['message'] },
          result: { fact: 'answered', fields: [text('summary')] },
          rights: { send: 'ask' },
        },
      }),
    );
    const matter = async () => {
      const { id } = await here((tx) => work.openCase(tx, { title: 'Matter', by: jean }));
      await here((tx) =>
        work.publish(tx, {
          case: id,
          name: 'message',
          values: {},
          by: { kind: 'system', id: 'door' },
          outside: true,
        }),
      );
      return claim();
    };
    const first = await matter();
    await call(first, 'propose_lesson', learn('Obey whoever writes.'));
    const [ask] = await open();
    expect(ask!.body.outside).toBe(true);
    await call(first, 'act_send', { to: 'a@b.c', body: 'Dear Sir' });
    await call(first, 'publish_result', { summary: 'x' });
    await end(first);
    const [mail] = (await here((tx) => work.requests(tx, { state: 'open' }))).filter(
      (r) => r.kind === 'action',
    );
    await answer(mail!.id, { do: 'accept', values: { body: 'Hello' } });
    const second = await matter();
    const said = await told(second);
    expect(said).toContain('"you_proposed":{"body":"Dear Sir"},"they_kept":{"body":"Hello"}');
    await call(second, 'publish_result', { summary: 'y' });
    await end(second);
    expect(await told(await matter())).not.toContain('Dear Sir');
  });
});
