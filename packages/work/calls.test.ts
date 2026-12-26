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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTools, createWork, type Run, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe.skipIf(!url)('calls', () => {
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
  const call = (run: Run, name: string, input: Record<string, unknown>) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const talk = async (agent = nora, words = 'Hello') => {
    await here(async (tx) => {
      const { id } = await work.open(tx, { by: jean, with: [{ kind: 'agent', id: agent }] });
      await work.say(tx, { case: id, actor: jean, text: words });
    });
    return claim();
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

  const ring = async (agent = nora) =>
    here(async (tx) => {
      const { id } = await work.open(tx, { by: jean, with: [{ kind: 'agent', id: agent }] });
      return { talk: id, run: await work.startCall(tx, id, jean.id) };
    });
  const story = (id: string) => here((tx) => work.story(tx, id));

  it('is a pass with the same tools, that no machine takes and that keeps what is said', async () => {
    const { talk: id, run } = await ring();
    expect(await inSystem(db, (tx) => work.claim(tx, jean.id))).toBeNull();
    const [names, brief] = await here(async (tx) => {
      const now = await work.current(tx, run.id);
      return [
        tools.list(now).map((t) => t.name),
        await tools.brief(tx, now, '2026-01-01', 'English'),
      ] as const;
    });
    expect(names).toEqual(
      expect.arrayContaining(['search_records', 'act_send', 'show', 'come_back']),
    );
    expect(names).not.toContain('ask_person');
    expect(brief).toContain('# A call');
    expect(brief).not.toContain('ask_person');

    // What it may not do alone is asked for there too.
    await call(run, 'act_send', { to: 'a@b.org', body: 'Hi' });
    expect((await story(id)).requests).toMatchObject([{ kind: 'action', state: 'open' }]);
    await here((tx) => work.heard(tx, run.id, jean, ' Good  morning '));
    await here((tx) => work.heard(tx, run.id, { kind: 'agent', id: nora }, 'Good morning Jean.'));
    expect(await here((tx) => work.heard(tx, run.id, jean, '  '))).toBeNull();
    // What is long is done in writing, once it is over.
    await call(run, 'come_back', { in_minutes: 1, why: 'Write the summary' });
    await here((tx) => work.endCall(tx, run.id, { program: 'voice' }));
    const after = await story(id);
    expect(after.messages.map((m) => m.text)).toEqual(['Good morning', 'Good morning Jean.']);
    expect(after.runs.map((r) => [r.state, r.call, r.back])).toEqual([
      ['done', true, null],
      ['ready', false, 'Write the summary'],
    ]);
    // Over is over: nothing more is said nor done in its name.
    await expect(here((tx) => work.heard(tx, run.id, jean, 'x'))).rejects.toEqual(
      coded('run_over'),
    );
    await expect(call(run, 'read_case', {})).rejects.toEqual(coded('run_over'));
  });

  it('waits its turn, is taken back when lost, and is never begun again by itself', async () => {
    const working = await talk();
    await expect(here((tx) => work.startCall(tx, working.case, jean.id))).rejects.toEqual(
      coded('busy'),
    );
    await expect(here((tx) => work.startCall(tx, working.case, randomUUID()))).rejects.toEqual(
      coded('case_unknown'),
    );
    const { talk: id, run } = await ring();
    // Written meanwhile: it is read once the call is over.
    await here((tx) => work.say(tx, { case: id, actor: jean, text: 'And this' }));
    expect(await inSystem(db, (tx) => work.claim(tx, jean.id))).toBeNull();
    // They call again: the first one was lost.
    const again = await here((tx) => work.startCall(tx, id, jean.id));
    expect(await here((tx) => work.holdCall(tx, run.id))).toBe(false);
    expect(await here((tx) => work.holdCall(tx, again.id))).toBe(true);
    await inSystem(db, (tx) =>
      tx.query(`update runs set lease_until = now() - interval '1 second' where id = $1`, [
        again.id,
      ]),
    );
    await here((tx) => work.lose(tx, again.id));
    expect((await story(id)).runs.filter((r) => r.call)).toMatchObject([
      { state: 'done', problem: 'lost' },
      { state: 'done', problem: 'lost' },
    ]);
    expect(await claim()).toMatchObject({ case: id, call: false });
  });

  it('is between a person and one agent', async () => {
    const group = await here((tx) =>
      work.open(tx, {
        by: jean,
        with: [
          { kind: 'agent', id: nora },
          { kind: 'agent', id: paul },
        ],
      }),
    );
    await expect(here((tx) => work.startCall(tx, group.id, jean.id))).rejects.toEqual(
      coded('no_call_here'),
    );
  });

  it('counts the voice of the last day, dictated or spoken', async () => {
    const { run } = await ring();
    await inSystem(db, (tx) =>
      tx.query(`update runs set started_at = now() - interval '90 seconds' where id = $1`, [
        run.id,
      ]),
    );
    await here((tx) => work.endCall(tx, run.id));
    await here((tx) => work.dictated(tx, jean.id, 4.2));
    const used = await here((tx) => work.voiceUsed(tx));
    expect(used).toBeGreaterThanOrEqual(95);
    expect(used).toBeLessThan(98);
    await inSystem(db, (tx) => tx.query(`update voice_uses set at = at - interval '2 days'`));
    expect(await here((tx) => work.voiceUsed(tx))).toBe(0);
  });
});
