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
import {
  createTools,
  createWork,
  type Reading,
  questionOf,
  type Verdict,
  verdictOf,
  WORK_MIGRATIONS,
} from './index.ts';

describe('what a reader is asked, and what is kept of its answer', () => {
  const reading: Reading = {
    by: 'Ann',
    text: 'How much is a desk?',
    before: [{ by: 'Max', text: 'Drawn.' }],
    people: ['Ann'],
    candidates: [
      { id: 'm', name: 'Max', here: true, given: [{ kind: 'job', name: 'Drawings' }] },
      {
        id: 'n',
        name: 'Nora',
        here: true,
        given: [
          { kind: 'role', name: 'Quotes', of: 'Sales' },
          { kind: 'skill', name: 'Prices', about: 'By wood' },
        ],
      },
      { id: 'o', name: 'Otto', here: false, given: [{ kind: 'job', name: 'Bills' }] },
    ],
  };
  const kept = (here: string[], elsewhere: string[] = [], for_agent = true) =>
    verdictOf(reading, { for_agent, here, elsewhere });

  it('tells what each was given, and who has just spoken', () => {
    const { read } = questionOf(reading);
    expect(read).toContain('A1.0 has just spoken here');
    expect(read).toContain('A2.1 role: Quotes (Sales)');
    expect(read).toContain('A2.2 knows how to: Prices. By wood');
    expect(read.indexOf('A3 Otto')).toBeGreaterThan(read.indexOf('# Agents elsewhere'));
    expect(read).toContain('Ann: How much is a desk?');
  });
  it('gives as a reason only what was really given', () => {
    expect(kept(['A2.1'])).toEqual({
      to: 'here',
      who: [{ id: 'n', because: { kind: 'role', name: 'Quotes', of: 'Sales' } }],
    });
    expect(kept(['A1.0'])).toEqual({ to: 'here', who: [{ id: 'm', because: { kind: 'before' } }] });
    // Codes that lead nowhere, twice the same agent, one put in the wrong place.
    expect(kept(['A9.1', 'A2.7', 'who?', 'A2.2', 'A2.1', 'A3.1'])).toMatchObject({
      to: 'here',
      who: [{ id: 'n', because: { kind: 'skill' } }],
    });
    expect(kept([], ['A3.1'])).toMatchObject({ to: 'elsewhere', who: [{ id: 'o' }] });
    expect(kept([])).toEqual({ to: 'here', who: [] });
    expect(kept(['A2.1'], [], false)).toEqual({ to: 'no one' });
    expect(() => verdictOf(reading, { here: 'A1' })).toThrow();
  });
});

const url = testDatabaseUrl();
describe.skipIf(!url)('who answers', () => {
  let test: TestDatabase;
  let db: Database;
  const base = createBase();
  const people = new Map([
    ['ann', 'Ann'],
    ['bob', 'Bob'],
  ]);
  const toRoute: string[] = [];
  const work = createWork({
    base,
    reads: true,
    peopleNames: () => Promise.resolve(people),
    people: () => Promise.resolve([...people].map(([id, name]) => ({ id, name }))),
    tell: (_, s) => void (s.kind === 'to_route' && toRoute.push(s.message)),
  });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>, viewer = 'ann') =>
    inSpace(db, space, f, { viewer });
  const person = (id: string) => ({ kind: 'person', id }) as const;
  const agent = (id: string) => ({ kind: 'agent', id }) as const;
  const hire = async (name: string, definition: object = {}) =>
    (
      await here((tx) =>
        work.saveAgent(tx, { owner: 'owner', definition: { name, ...definition } }),
      )
    ).id;
  const say = (talk: string, text: string, actor: Actor = person('ann')) =>
    here((tx) => work.say(tx, { case: talk, actor, text }));
  const group = (...ids: string[]) =>
    here((tx) =>
      work.open(tx, { by: person('ann'), with: [person('bob'), ...ids.map(agent)], group: true }),
    ).then((c) => c.id);
  /** What the application does with a message to sort. */
  const sort = async (verdict: (r: Reading) => Verdict | null) => {
    const id = toRoute.shift()!;
    const reading = (await here((tx) => work.reading(tx, id), ''))!;
    await here((tx) => work.route(tx, id, verdict(reading)), '');
    return reading;
  };
  const waiting = async (talk: string) =>
    (await here((tx) => work.story(tx, talk))).runs
      .filter((r) => r.state === 'ready')
      .map(({ agent, must, because }) => ({ agent, must, because }));
  const route = async (talk: string) =>
    (await here((tx) => work.story(tx, talk))).messages.findLast((m) => m.route)?.route;
  const role = (name: string) => ({ kind: 'job' as const, name });
  let nora: string;
  let max: string;
  let otto: string;

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const prices = await here((tx) => work.saveSkill(tx, { name: 'Prices', text: 'By wood.' }));
    nora = await hire('Nora', { role: 'Quotes', skills: [prices.id] });
    max = await hire('Max', { role: 'Drawings' });
    otto = await hire('Otto', { role: 'Bills' });
  });
  beforeEach(() => void toRoute.splice(0));
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('1. wakes only the named one; a person named wakes no agent; the whole team wakes all', async () => {
    const talk = await group(nora, max);
    await say(talk, '@Max a lamp?');
    expect(await waiting(talk)).toEqual([{ agent: max, must: true, because: null }]);
    const other = await group(nora, max);
    await say(other, '@Bob lunch?');
    expect(await waiting(other)).toEqual([]);
    await say(other, '@équipe where are we?');
    expect((await waiting(other)).map((r) => r.agent).sort()).toEqual([nora, max].sort());
    expect(toRoute).toEqual([]);
  });

  it('2. without a name, wakes the one that was given what answers, and says why', async () => {
    const team = await here((tx) =>
      work.saveTeam(tx, {
        definition: {
          name: 'Sales',
          members: [person('ann'), agent(nora), agent(max)],
          roles: [{ id: randomUUID(), name: 'Estimates', who: nora, does: 'Says the price' }],
        },
      }),
    );
    const { id: talk } = await here((tx) => work.open(tx, { by: person('ann'), team: team.id }));
    await say(talk, 'How much is a desk?');
    expect(await route(talk)).toEqual({ state: 'reading', who: [] });
    expect(await waiting(talk)).toEqual([]);
    const because = { kind: 'role' as const, name: 'Estimates', of: 'Sales' };
    const seen = await sort(() => ({ to: 'here', who: [{ id: nora, because }] }));
    expect(seen).toMatchObject({ by: 'Ann', text: 'How much is a desk?', people: ['Ann'] });
    expect(seen.candidates.map((c) => [c.name, c.here])).toEqual([
      ['Nora', true],
      ['Max', true],
      ['Otto', false],
    ]);
    expect(seen.candidates[0]!.given).toEqual([
      role('Quotes'),
      { ...because, about: 'Says the price' },
      { kind: 'skill', name: 'Prices', about: 'By wood.' },
    ]);
    expect(await waiting(talk)).toEqual([{ agent: nora, must: true, because }]);
    expect(await route(talk)).toMatchObject({ state: 'called' });
  });

  it('3. wakes nobody for what is not asked of an agent; a person may still call the group’s', async () => {
    const talk = await group(nora, max);
    const said = await say(talk, 'See you tomorrow');
    await sort(() => ({ to: 'no one' }));
    expect(await waiting(talk)).toEqual([]);
    expect(await route(talk)).toEqual({ state: 'quiet', who: [] });
    const choose = (id: string) =>
      here((tx) => work.chooseAgent(tx, { case: talk, message: said.id, agent: id }));
    await expect(choose(max)).rejects.toMatchObject({ code: 'agent_unknown' });
    await choose(nora);
    expect(await waiting(talk)).toEqual([{ agent: nora, must: true, because: { kind: 'chosen' } }]);
  });

  it('4 and 5. several, or one from elsewhere: a person chooses, once', async () => {
    const talk = await group(nora, max);
    const said = await say(talk, 'A post, with its price');
    const who = [
      { id: nora, because: role('Quotes') },
      { id: max, because: role('Drawings') },
    ];
    await sort(() => ({ to: 'here', who }));
    expect(await waiting(talk)).toEqual([]);
    expect(await route(talk)).toEqual({ state: 'choose', who });
    const choose = (message: string, id: string) =>
      here((tx) => work.chooseAgent(tx, { case: talk, message, agent: id }));
    await expect(choose(said.id, otto)).rejects.toMatchObject({ code: 'agent_unknown' });
    await choose(said.id, max);
    await expect(choose(said.id, nora)).rejects.toMatchObject({ code: 'already_answered' });
    expect(await waiting(talk)).toEqual([{ agent: max, must: true, because: role('Drawings') }]);

    const bill = await say(talk, 'Who has not paid?');
    await sort(() => ({ to: 'elsewhere', who: [{ id: otto, because: role('Bills') }] }));
    await choose(bill.id, otto);
    expect(await waiting(talk)).toContainEqual({ agent: otto, must: true, because: role('Bills') });
    // It answers there without being of it, and goes on when it is still about that.
    let run;
    do run = (await inSystem(db, (tx) => work.claim(tx, 'owner')))!.run;
    while (
      run.agent !== otto &&
      (await here((tx) => work.finish(tx, run!.id, { how: 'done', said: 'x' }), '')) === undefined
    );
    await here(async (tx) => {
      const now = await work.current(tx, run.id);
      expect((await tools.call(tx, now, 'read_case', {})).text).toContain('Who has not paid?');
    }, '');
    await here((tx) => work.finish(tx, run.id, { how: 'done', said: 'The hotel.' }), '');
    expect((await here((tx) => work.membersOf(tx, talk))).map((m) => m.id)).not.toContain(otto);
    await say(talk, 'Since when?');
    const next = await sort(() => ({ to: 'no one' }));
    expect(next.candidates.find((c) => c.name === 'Otto')!.here).toBe(true);
    expect(next.before.at(-1)).toEqual({ by: 'Otto', text: 'The hotel.' });
  });

  it('6 and 7. the agent of the group takes what nobody was given, and is told so', async () => {
    const talk = await group(nora, max);
    await expect(here((tx) => work.setLead(tx, talk, otto))).rejects.toMatchObject({
      code: 'agent_unknown',
    });
    await here((tx) => work.setLead(tx, talk, max));
    await say(talk, 'Which insurance?');
    await sort(() => ({ to: 'here', who: [] }));
    expect(await waiting(talk)).toEqual([{ agent: max, must: true, because: { kind: 'group' } }]);
    let run;
    do run = (await inSystem(db, (tx) => work.claim(tx, 'owner')))!.run;
    while (
      run.case !== talk &&
      (await here((tx) => work.finish(tx, run!.id, { how: 'done', said: 'x' }), '')) === undefined
    );
    await here(async (tx) => {
      const told = await tools.instructions(tx, await work.current(tx, run.id), 'today', 'English');
      expect(told).toContain('No agent here was given what answers this');
    }, '');
    await here((tx) => work.finish(tx, run.id, { how: 'done', said: 'I do not know.' }), '');
    await here((tx) => work.setLead(tx, talk, 'none'));
    await say(talk, 'And now?');
    expect(toRoute).toEqual([]);
    expect(await waiting(talk)).toEqual([]);
  });

  it('8. nothing read in time: the agent of the group may stay silent; a stop leaves nothing behind', async () => {
    const talk = await group(nora, max);
    const said = await say(talk, 'Is it ready?');
    const left = await inSystem(db, (tx) => work.tidy(tx, { starting: true }));
    expect(left.unread).toEqual([{ space, message: said.id }]);
    expect((await inSystem(db, (tx) => work.tidy(tx))).unread).toEqual([]);
    await sort(() => null);
    expect(await waiting(talk)).toEqual([{ agent: nora, must: false, because: { kind: 'group' } }]);
    // Said again, it is settled: no one else is called.
    await here((tx) => work.route(tx, said.id, { to: 'no one' }), '');
    expect(await here((tx) => work.reading(tx, said.id), '')).toBeNull();
    expect(await route(talk)).toMatchObject({ state: 'called' });
  });
});
