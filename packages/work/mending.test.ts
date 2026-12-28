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
import { createTestDatabase, type TestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTools, createWork, type Signal, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('what one said, corrected or taken back; an agent, stopped', () => {
  let test: TestDatabase;
  let db: Database;
  const base = createBase();
  const people = new Map(['ann', 'bob'].map((id) => [id, id[0]!.toUpperCase() + id.slice(1)]));
  let told: Signal[] = [];
  const work = createWork({
    base,
    peopleNames: () => Promise.resolve(people),
    people: () => Promise.resolve([...people].map(([id, name]) => ({ id, name }))),
    tell: (_, s) => void told.push(s),
  });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>, viewer = 'ann') =>
    inSpace(db, space, f, { viewer });
  const person = (id: string) => ({ kind: 'person', id }) as const;
  const coded = (code: string) => expect.objectContaining({ code });
  let nora: string;
  let max: string;
  let id: string;

  const say = (text: string, by = 'ann', more: object = {}) =>
    here((tx) => work.say(tx, { case: id, actor: person(by), text, ...more }), by);
  const edit = (message: string, text: string, by = 'ann') =>
    here((tx) => work.edit(tx, { case: id, message, by: person(by) }, text), by);
  const back = (message: string, by = 'ann') =>
    here((tx) => work.takeBack(tx, { case: id, message, by: person(by) }), by);
  const story = () => here((tx) => work.story(tx, id));
  const ready = async () =>
    (await story()).runs.filter((r) => r.state === 'ready').map((r) => r.agent);
  const claim = () => inSystem(db, (tx) => work.claim(tx, 'owner'));
  const finish = (run: string, end: object = {}) =>
    inSpace(db, space, (tx) => work.finish(tx, run, { how: 'done', said: 'Done.', ...end }));

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const hire = (name: string) =>
      here((tx) => work.saveAgent(tx, { owner: 'owner', definition: { name } }));
    nora = (await hire('Nora')).id;
    max = (await hire('Max')).id;
  });
  beforeEach(async () => {
    const members = [person('bob'), ...[nora, max].map((a) => ({ kind: 'agent' as const, id: a }))];
    ({ id } = await here((tx) =>
      work.open(tx, { by: person('ann'), with: members, title: 'Us', group: true }),
    ));
    await here((tx) => work.setLead(tx, id, 'none'));
    told = [];
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('4 and 7. one corrects one’s own words, and nobody else’s', async () => {
    const { id: message } = await say('It costs 700');
    await edit(message, '  It costs 790 ');
    const now = (await story()).messages[0]!;
    expect(now.text).toBe('It costs 790');
    expect(now.edited).toBeInstanceOf(Date);
    const find = (text: string) => here((tx) => work.find(tx, { text }));
    expect(await find('700')).toEqual([]);
    expect(await find('790')).toHaveLength(1);
    await expect(edit(message, 'Free', 'bob')).rejects.toEqual(coded('not_allowed'));
    await expect(back(message, 'bob')).rejects.toEqual(coded('not_allowed'));
    await expect(edit(message, ' ')).rejects.toEqual(coded('empty_message'));
    await expect(edit(randomUUID(), 'x')).rejects.toEqual(coded('not_found'));
    const vote = await say('Tea?', 'ann', { vote: { question: 'Tea?', options: ['Yes', 'No'] } });
    await expect(edit(vote.id, 'Coffee?')).rejects.toEqual(coded('bad_request'));
  });

  it('5. naming someone while correcting calls them, once', async () => {
    const { id: message } = await say('What of the stand?');
    expect(await ready()).toEqual([]);
    await edit(message, '@Nora what of the stand?');
    expect(await ready()).toEqual([nora]);
    await finish((await claim())!.run.id);
    await edit(message, '@Nora what of the stand, please? @Bob look');
    expect(await ready()).toEqual([]);
    expect(told.filter((s) => s.kind === 'said')).toMatchObject([{ to: ['bob'], case: id }]);
    await edit(message, '@team what of the stand?');
    expect(await ready()).toEqual([max]);
    await edit(message, '@Nora what of the stand?');
    await finish((await claim())!.run.id);
    expect(await ready()).toEqual([]);
  });

  it('6. taken back: nothing is kept, and nobody wakes for it', async () => {
    const records = [randomUUID()];
    const said = await say('@Nora the secret', 'ann', { records });
    const at = { case: id, message: said.id, by: person('bob') };
    await here((tx) => work.pin(tx, at, true), 'bob');
    await here((tx) => work.react(tx, at, '👍', true), 'bob');
    expect(await ready()).toEqual([nora]);
    await back(said.id);
    expect(await ready()).toEqual([]);
    expect(await story()).toMatchObject({ messages: [], pins: [] });
    const { rows } = await inSpace(db, space, (tx) =>
      tx.query(
        `select text, records, pinned, (select count(*)::int from marks where message_id = m.id) as marks
         from messages m where id = $1`,
        [said.id],
      ),
    );
    expect(rows).toEqual([{ text: '', records: [], pinned: null, marks: 0 }]);
    await expect(back(said.id)).rejects.toEqual(coded('not_found'));
    // Two in a row: the second still waits for its answer.
    const one = await say('@Nora first');
    await say('@Nora second');
    await back(one.id);
    expect(await ready()).toEqual([nora]);
    const listed = await here((tx) => work.cases(tx, { member: 'bob' }), 'bob');
    expect(listed.find((c) => c.id === id)).toMatchObject({
      unread: 1,
      last: { text: '@Nora second' },
    });
    await finish((await claim())!.run.id);
  });

  it('6. with answers below, its place stays', async () => {
    const root = await say('A subject');
    const reply = await say('An answer', 'bob', { thread: root.id });
    await back(root.id);
    expect((await story()).messages).toMatchObject([{ gone: true, text: '', replies: { n: 1 } }]);
    const thread = () => here((tx) => work.threadOf(tx, id, root.id));
    expect((await thread()).map((m) => m.text)).toEqual(['', 'An answer']);
    await back(reply.id, 'bob');
    expect((await story()).messages).toEqual([]);
  });

  it('8. stopped at once: what it wrote stays, it calls no one, and may be called again', async () => {
    await say('@Nora write a long text');
    const first = (await claim())!;
    const stop = (run: string) => here((tx) => work.stop(tx, { case: id, run, by: person('bob') }));
    await stop(first.run.id);
    expect(told).toContainEqual({ kind: 'run.stopped', run: first.run.id, owner: 'owner' });
    await expect(inSystem(db, (tx) => work.byToken(tx, first.token))).rejects.toEqual(
      coded('run_over'),
    );
    await finish(first.run.id, { how: 'error', problem: 'stopped', said: 'Once @Max upon' });
    let now = await story();
    expect(now.messages.at(-1)).toMatchObject({ text: 'Once @Max upon', run: first.run.id });
    expect(now.runs).toMatchObject([{ state: 'dropped', stopped: { by: person('bob') } }]);
    // Over already: nothing more happens.
    await stop(first.run.id);

    await say('@Nora go on');
    const second = (await claim())!;
    const brief = await inSpace(db, space, async (tx) =>
      tools.brief(tx, await work.current(tx, second.run.id), '2027-01-01', 'English'),
    );
    expect(brief).toContain('"you_were_stopped_there":true');
    // A program that did not hear it went on for nothing.
    await stop(second.run.id);
    await finish(second.run.id, { said: 'All the text' });
    now = await story();
    expect(now.messages.at(-1)!.text).toBe('@Nora go on');

    await say('@Nora wait');
    const [waiting] = (await story()).runs.filter((r) => r.state === 'ready');
    await stop(waiting!.id);
    expect(await claim()).toBeNull();
  });

  it('1. an agent is told which records are joined, by their ids alone', async () => {
    const records = [randomUUID()];
    await say('@Nora look at this', 'ann', { records });
    const { run } = (await claim())!;
    const brief = await inSpace(db, space, async (tx) =>
      tools.brief(tx, await work.current(tx, run.id), '2027-01-01', 'English'),
    );
    expect(brief).toContain(`"records_joined":["${records[0]}"]`);
    await finish(run.id);
  });
});
