import { randomUUID } from 'node:crypto';
import { BASE_MIGRATIONS, createBase } from '@kete/base';
import {
  type Actor,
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
describe.skipIf(!url)('channels and threads', () => {
  let test: TestDatabase;
  let db: Database;
  const base = createBase();
  const people = new Map(
    ['ann', 'bob', 'cat', 'eve'].map((id) => [id, id[0]!.toUpperCase() + id.slice(1)]),
  );
  let told: Extract<Signal, { kind: 'said' }>[] = [];
  let toSort: string[] = [];
  const work = createWork({
    base,
    reads: true,
    peopleNames: () => Promise.resolve(people),
    people: () => Promise.resolve([...people].map(([id, name]) => ({ id, name }))),
    tell: (_, s) => {
      if (s.kind === 'said') told.push(s);
      if (s.kind === 'to_route') toSort.push(s.message);
    },
  });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>, viewer = 'ann') =>
    inSpace(db, space, f, { viewer });
  const person = (id: string) => ({ kind: 'person', id }) as const;
  const agent = (id: string) => ({ kind: 'agent', id }) as const;
  const coded = (code: string) => expect.objectContaining({ code });
  let nora: string;
  let max: string;
  let team: string;

  const saveTeam = (...ids: string[]) =>
    // Whoever changes a team is not always in it.
    here(
      (tx) =>
        work.saveTeam(tx, {
          ...(team ? { id: team } : {}),
          definition: { name: 'Shop', members: [agent(nora), ...ids.map(person)] },
        }),
      'eve',
    ).then((g) => (team = g.id));
  const open = (given: object, by = 'ann', manages = false) =>
    here((tx) => work.openChannel(tx, given, person(by), { manages }), by);
  const say = (talk: string, text: string, by: Actor = person('ann'), thread?: string) =>
    here((tx) => work.say(tx, { case: talk, actor: by, text, thread }), by.id);
  const story = (talk: string, viewer = 'ann', from?: string) =>
    here((tx) => work.story(tx, talk, { from }), viewer);
  const members = async (talk: string) =>
    (await inSpace(db, space, (tx) => work.membersOf(tx, talk))).map((m) => m.id).sort();
  const listed = async (talk: string, viewer: string) =>
    (await here((tx) => work.cases(tx, { member: viewer }), viewer)).find((c) => c.id === talk);
  /** The next agent takes its work, uses its tools, then says this. */
  async function works(said: string, use?: (run: string) => Promise<unknown>) {
    const got = await inSystem(db, (tx) => work.claim(tx, 'owner'));
    const id = got!.run.id;
    const now = <T>(f: (tx: Scoped, now: Awaited<ReturnType<typeof work.current>>) => Promise<T>) =>
      inSpace(db, space, async (tx) => f(tx, await work.current(tx, id)));
    const brief = await now((tx, n) => tools.brief(tx, n, '2027-01-01', 'English'));
    await use?.(id);
    await inSpace(db, space, (tx) => work.finish(tx, id, { how: 'done', said }));
    return { run: got!.run, brief };
  }
  const tool = (run: string, name: string, raw: object) =>
    inSpace(db, space, async (tx) => tools.call(tx, await work.current(tx, run), name, { ...raw }));

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const hire = (name: string) =>
      here((tx) => work.saveAgent(tx, { owner: 'owner', definition: { name } }));
    nora = (await hire('Nora')).id;
    max = (await hire('Max')).id;
    await saveTeam('ann', 'bob');
  });
  beforeEach(() => void ((told = []), (toSort = [])));
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  describe('1 and 2. who is in a channel', () => {
    it('is of the team, comes and goes with it, and one invited stays', async () => {
      const id = await open({ kind: 'talk', name: 'Aubry', team, members: [person('cat')] });
      expect(await members(id)).toEqual(['ann', 'bob', 'cat', nora].sort());
      expect((await story(id, 'bob')).case).toMatchObject({ channel: 'talk', ofTeam: team });
      await expect(story(id, 'eve')).rejects.toEqual(coded('case_unknown'));
      await saveTeam('ann', 'eve');
      expect(await members(id)).toEqual(['ann', 'cat', 'eve', nora].sort());
      await saveTeam('ann', 'bob');
      expect(await members(id)).toEqual(['ann', 'bob', 'cat', nora].sort());
      await expect(here((tx) => work.leaveTalk(tx, id, 'ann'))).rejects.toEqual(
        coded('not_a_group'),
      );
      await here((tx) => work.leaveTalk(tx, id, 'cat'), 'cat');
      expect(await members(id)).not.toContain('cat');
    });
    it('does not begin with all that was said before for whoever comes', async () => {
      const id = await open({ kind: 'talk', name: 'Late', team });
      await say(id, 'Before');
      await saveTeam('ann', 'bob', 'cat');
      expect((await listed(id, 'cat'))!.unread).toBe(0);
      expect((await listed(id, 'bob'))!.unread).toBe(1);
      await say(id, 'After');
      expect((await listed(id, 'cat'))!.unread).toBe(1);
      await saveTeam('ann', 'bob');
    });
    it('is opened by one of the team, or by who manages', async () => {
      await expect(open({ kind: 'talk', name: 'Cat', team }, 'cat')).rejects.toEqual(
        coded('not_in_team'),
      );
      const id = await open({ kind: 'talk', name: 'Cat', team }, 'cat', true);
      expect(await members(id)).toContain('cat');
      await expect(open({ kind: 'talk', name: 'cát', team })).rejects.toEqual(coded('name_taken'));
      await expect(open({ kind: 'talk', name: 'Nowhere' })).rejects.toEqual(coded('bad_request'));
    });
    it('private: nobody learns of it, not even by its name', async () => {
      const id = await open({ kind: 'private', name: 'Pay', team, members: [person('bob')] });
      expect(await members(id)).toEqual(['ann', 'bob']);
      await expect(story(id, 'eve')).rejects.toEqual(coded('case_unknown'));
      expect(await listed(id, 'eve')).toBeUndefined();
      await expect(
        here((tx) => work.setChannel(tx, id, { name: 'X' }, person('eve')), 'eve'),
      ).rejects.toEqual(coded('case_unknown'));
      await open({ kind: 'talk', name: 'Pay', team }, 'eve', true);
      await here((tx) =>
        work.setChannel(tx, id, { about: 'Raises', members: [person('cat')] }, person('ann')),
      );
      expect(await members(id)).toEqual(['ann', 'cat']);
      expect((await story(id)).case).toMatchObject({ title: 'Pay', about: 'Raises' });
    });
    it('stays with those who were there when the team goes', async () => {
      const { id: gone } = await here((tx) =>
        work.saveTeam(tx, {
          definition: { name: 'Short', members: [person('ann'), person('bob')] },
        }),
      );
      const id = await open({ kind: 'talk', name: 'Plans', team: gone });
      await here((tx) => work.removeTeam(tx, gone), 'eve');
      expect((await story(id, 'bob')).case).toMatchObject({
        group: true,
        channel: null,
        title: 'Plans',
      });
      await saveTeam('ann', 'bob');
      expect(await members(id)).toEqual(['ann', 'bob']);
      await here((tx) => work.leaveTalk(tx, id, 'bob'), 'bob');
      expect(await members(id)).toEqual(['ann']);
    });
  });

  it('3. announcements: all read, a few write, no agent wakes, a thread is open', async () => {
    await expect(open({ kind: 'news', name: 'News' })).rejects.toEqual(coded('not_allowed'));
    const id = await open({ kind: 'news', name: 'News', publish: ['bob'] }, 'ann', true);
    expect(await members(id)).toEqual(['ann', 'bob', 'cat', 'eve']);
    await expect(say(id, 'Me too', person('cat'))).rejects.toEqual(coded('cannot_publish'));
    const said = await say(id, '@Nora We close on Monday');
    expect(told.at(-1)!.to.sort()).toEqual(['bob', 'cat', 'eve']);
    expect((await story(id)).runs).toEqual([]);
    expect(toSort).toEqual([]);
    await say(id, 'All day?', person('cat'), said.id);
    expect(told.at(-1)).toMatchObject({ to: ['ann'], thread: said.id });
    expect((await story(id)).runs).toEqual([]);
    await inSpace(db, space, (tx) => work.arrive(tx, 'dan'));
    expect(await members(id)).toContain('dan');
    expect((await listed(id, 'dan'))!.unread).toBe(0);
    await inSpace(db, space, (tx) => work.leave(tx, 'dan'));
    expect(await members(id)).not.toContain('dan');
    expect(await here((tx) => work.tends(tx, id, 'cat'), 'cat')).toBe(false);
    await expect(
      here((tx) => work.setChannel(tx, id, { publish: [] }, person('ann'))),
    ).rejects.toEqual(coded('nobody_publishes'));
  });

  it('archived, it is read and found, and nobody writes in it until it opens again', async () => {
    const id = await open({ kind: 'talk', name: 'Past', team });
    const said = await say(id, 'An old measure');
    const set = (state: 'open' | 'closed') =>
      here((tx) => work.setCase(tx, id, { state }, person('ann')));
    await set('closed');
    await expect(say(id, 'More')).rejects.toEqual(coded('talk_closed'));
    await expect(say(id, 'More', person('bob'), said.id)).rejects.toEqual(coded('talk_closed'));
    expect((await story(id, 'bob')).messages).toHaveLength(1);
    expect((await here((tx) => work.find(tx, { text: 'measure' }))).map((m) => m.id)).toEqual([
      said.id,
    ]);
    await set('open');
    await say(id, 'More');
  });
  it('all that a place keeps is listed, however old, and groups are not', async () => {
    const id = await open({ kind: 'talk', name: 'Kept', team });
    const { id: group } = await here((tx) =>
      work.open(tx, { by: person('ann'), with: [person('bob')], group: true, title: 'Us' }),
    );
    const kept = (await here((tx) => work.cases(tx, { member: 'ann', kept: true }))).map(
      (c) => c.id,
    );
    expect(kept).toContain(id);
    expect(kept).not.toContain(group);
  });

  it('4. a project has its talk, that follows its members', async () => {
    const definition = {
      name: 'Fair',
      objective: { text: 'Twenty contacts' },
      members: [{ ...person('ann'), part: '' }],
    };
    const { id: project, talk: none } = await here((tx) => work.saveProject(tx, { definition }));
    expect(none).toBeNull();
    const { id } = await here((tx) => work.open(tx, { by: person('ann'), project }));
    expect((await here((tx) => work.open(tx, { by: person('ann'), project }))).id).toBe(id);
    await expect(
      here((tx) => work.open(tx, { by: person('cat'), project }), 'cat'),
    ).rejects.toEqual(coded('not_in_team'));
    const channel = await open({ kind: 'talk', name: 'Stand', project });
    await here(
      (tx) =>
        work.saveProject(tx, {
          id: project,
          definition: {
            ...definition,
            members: [
              ...definition.members,
              { ...agent(max), part: 'Draws' },
              { ...person('cat'), part: '' },
            ],
          },
        }),
      'eve',
    );
    for (const talk of [id, channel])
      expect(await members(talk)).toEqual(['ann', 'cat', max].sort());
    await here((tx) => work.removeProject(tx, project));
    expect((await story(id, 'cat')).case).toMatchObject({
      title: 'Fair',
      project: null,
      group: true,
    });
  });

  describe('5. threads', () => {
    let id: string;
    beforeAll(async () => {
      id = await open({ kind: 'talk', name: 'Threads', team, members: [agent(max)] });
    });
    it('keep the answers beside the talk, counted, and told to who is in them', async () => {
      const said = await say(id, 'Shall we paint it?');
      const other = await say(id, 'And the door?');
      const reply = await say(id, 'In blue', person('bob'), said.id);
      await say(id, 'In red', person('bob'), other.id);
      expect(told.at(-2)).toMatchObject({ to: ['ann'], thread: said.id });
      const now = await story(id);
      expect(now.messages.map((m) => m.text)).toEqual(['Shall we paint it?', 'And the door?']);
      expect(now.messages[0]!.replies).toMatchObject({ n: 1, who: [person('bob')], seen: 0 });
      expect((await here((tx) => work.threadOf(tx, id, said.id))).map((m) => m.text)).toEqual([
        'Shall we paint it?',
        'In blue',
      ]);
      await here((tx) => work.seen(tx, id, 'ann'));
      expect((await listed(id, 'ann'))!.unread).toBe(2);
      await here((tx) => work.seenIn(tx, id, said.id, 'ann'));
      expect((await listed(id, 'ann'))!.unread).toBe(1);
      expect((await listed(id, 'bob'))!.last!.text).toBe('And the door?');
      await expect(say(id, 'x', person('ann'), reply.id)).rejects.toEqual(
        coded('thread_in_thread'),
      );
      const elsewhere = await open({ kind: 'talk', name: 'Else', team });
      await expect(say(elsewhere, 'x', person('ann'), said.id)).rejects.toEqual(coded('not_found'));
    });
    it('an agent called there answers there, having read it, then goes on; two are not mixed', async () => {
      const one = await say(id, 'The first subject');
      const two = await say(id, 'The second subject');
      await say(id, '@Nora what of the first?', person('ann'), one.id);
      await say(id, '@Nora what of the second?', person('bob'), two.id);
      const first = await works('First answered');
      expect(first.run).toMatchObject({ thread: one.id, asker: 'ann' });
      expect(first.brief).toContain('You were called in a thread');
      const read = JSON.parse(/# The case.*\n(.*)/.exec(first.brief)![1]!) as {
        thread: { text: string }[];
      };
      expect(read.thread.map((m) => m.text)).toEqual([
        'The first subject',
        '@Nora what of the first?',
      ]);
      expect((await works('Second answered')).run.thread).toBe(two.id);
      const texts = async (root: string) =>
        (await here((tx) => work.threadOf(tx, id, root))).map((m) => m.text);
      expect((await texts(one.id)).at(-1)).toBe('First answered');
      expect((await texts(two.id)).at(-1)).toBe('Second answered');
      expect((await story(id)).messages.at(-1)!.text).toBe('The second subject');
      toSort = [];
      await say(id, 'And after?', person('ann'), one.id);
      expect(toSort).toEqual([]);
      const next = (await story(id)).runs.at(-1)!;
      expect(next).toMatchObject({
        agent: nora,
        thread: one.id,
        must: false,
        because: { kind: 'thread' },
      });
      expect((await works('Then this')).brief).toContain('the last agent to speak in it');
      // Its own words call no one, and it is not called by itself.
      expect((await story(id)).runs.filter((r) => r.state === 'ready')).toEqual([]);
    });
    it('what names no one is read with its thread', async () => {
      const root = await say(id, 'A quiet subject');
      await say(id, 'Beside it');
      toSort = [];
      const reply = await say(id, 'Who knows?', person('bob'), root.id);
      expect(toSort).toEqual([reply.id]);
      const reading = await inSpace(db, space, (tx) => work.reading(tx, reply.id));
      expect(reading!.before.map((m) => m.text)).toEqual(['A quiet subject']);
      await inSpace(db, space, (tx) =>
        work.route(tx, reply.id, {
          to: 'here',
          who: [{ id: max, because: { kind: 'job', name: 'x' } }],
        }),
      );
      expect((await story(id)).runs.at(-1)).toMatchObject({ agent: max, thread: root.id });
      await works('I do');
    });
  });

  it('6 and 7. signs and pins, by those who are there', async () => {
    const id = await open({ kind: 'talk', name: 'Signs', team });
    const { id: message } = await say(id, 'Done');
    const at = { case: id, message };
    const seen = async () => (await story(id)).messages[0]!;
    await here((tx) => work.react(tx, { ...at, by: person('ann') }, '👍', true));
    await here((tx) => work.react(tx, { ...at, by: person('ann') }, '👍', true));
    await here((tx) => work.react(tx, { ...at, by: person('bob') }, '👍', true), 'bob');
    expect((await seen()).marks.map((m) => [m.id, m.value])).toEqual([
      ['ann', '👍'],
      ['bob', '👍'],
    ]);
    await here((tx) => work.react(tx, { ...at, by: person('ann') }, '👍', false));
    expect((await seen()).marks).toHaveLength(1);
    await expect(
      here((tx) => work.react(tx, { ...at, by: person('ann') }, 'no', true)),
    ).rejects.toEqual(coded('bad_request'));
    await expect(
      here((tx) => work.react(tx, { ...at, by: person('cat') }, '👍', true), 'cat'),
    ).rejects.toEqual(coded('not_found'));
    await here((tx) => work.pin(tx, { ...at, by: person('bob') }, true), 'bob');
    expect((await story(id)).pins).toMatchObject([{ id: message, pinned: { by: person('bob') } }]);
    await here((tx) => work.pin(tx, { ...at, by: person('ann') }, false));
    expect((await story(id)).pins).toEqual([]);
  });

  it('8. a vote: one opinion each, a decision that stays, an agent that asks and goes on', async () => {
    const id = await open({ kind: 'talk', name: 'Votes', team, members: [agent(max)] });
    await say(id, '@Nora ask them which day');
    let vote = '';
    await works('Tell me.', async (run) => {
      expect(
        await tool(run, 'start_vote', { question: 'Which day?', options: ['Monday'] }).catch(
          (e: unknown) => e,
        ),
      ).toEqual(coded('bad_request'));
      const { text } = await tool(run, 'start_vote', {
        question: 'Which day?',
        options: ['Monday', 'Friday'],
      });
      vote = /id is ([0-9a-f-]{36})/.exec(text)![1]!;
    });
    const at = (by: Actor) => ({ case: id, message: vote, by });
    const card = async () => (await story(id)).messages.find((m) => m.id === vote)!;
    await here((tx) => work.cast(tx, at(person('ann')), '1'));
    await here((tx) => work.cast(tx, at(person('ann')), '2'));
    await here((tx) => work.cast(tx, at(person('bob')), '1'), 'bob');
    await say(id, '@Max and you?');
    const { brief } = await works('Friday is dry.', (run) =>
      tool(run, 'cast_vote', { vote, option: '2' }),
    );
    expect(brief).toContain('"chosen_by":["Ann"]');
    expect((await card()).marks.map((m) => [m.id, m.value])).toEqual([
      ['ann', '2'],
      ['bob', '1'],
      [max, '2'],
    ]);
    await expect(here((tx) => work.cast(tx, at(person('ann')), '9'))).rejects.toEqual(
      coded('bad_request'),
    );
    await here((tx) => work.decide(tx, at(person('bob')), '2', false), 'bob');
    expect((await card()).vote!.decided).toMatchObject({ option: '2', by: person('bob') });
    await expect(here((tx) => work.cast(tx, at(person('ann')), '1'))).rejects.toEqual(
      coded('vote_over'),
    );
    const after = await works('Friday then.');
    expect(after.run).toMatchObject({ agent: nora, because: { kind: 'vote' }, asker: 'bob' });
    expect(after.brief).toContain('Friday, by Bob');

    const mine = await here((tx) =>
      work.say(tx, {
        case: id,
        actor: person('ann'),
        text: 'Tea?',
        vote: { question: 'Tea?', options: ['Yes', 'No'] },
      }),
    );
    const close = (by: string, manages: boolean) =>
      here(
        (tx) => work.decide(tx, { case: id, message: mine.id, by: person(by) }, '1', manages),
        by,
      );
    await expect(close('bob', false)).rejects.toEqual(coded('not_allowed'));
    await close('bob', true);
  });

  it('9. finds what was said, far back, and nothing of what one does not read', async () => {
    const id = await open({ kind: 'talk', name: 'Long', team });
    const old = await say(id, 'L’adresse du Stand : Hall É, allée 12');
    const answer = await say(id, 'Allée 14 en fait', person('bob'), old.id);
    await inSpace(db, space, (tx) =>
      tx.query(
        `insert into messages (space_id, case_id, actor, text)
         select kete_space(), $1, '{"kind":"person","id":"ann"}', 'n ' || n from generate_series(1, 620) n`,
        [id],
      ),
    );
    const find = (text: string, viewer = 'ann', talk?: string) =>
      here((tx) => work.find(tx, { text, talk }), viewer);
    expect((await find('hall STAND')).map((m) => m.id)).toEqual([old.id]);
    expect((await find('allee')).map((m) => m.id)).toEqual([answer.id, old.id]);
    expect(await find('allee', 'cat')).toEqual([]);
    expect(await find('  ')).toEqual([]);
    const last = await story(id);
    expect([last.messages.length, last.earlier]).toEqual([500, true]);
    for (const at of [old.id, answer.id]) {
      const all = await story(id, 'ann', at);
      expect([all.messages.length, all.earlier, all.messages[0]!.id]).toEqual([621, false, old.id]);
    }
  });
});
