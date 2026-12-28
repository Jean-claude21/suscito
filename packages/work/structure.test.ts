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
import { createTools, createWork, type TeamDefinition, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const NAMES = new Map([
  ['ann', 'Ann'],
  ['bob', 'Bob'],
]);

describe.skipIf(!url)('structure', () => {
  let test: TestDatabase;
  let db: Database;
  let lia: string;
  let max: string;
  const base = createBase();
  const work = createWork({ base, peopleNames: async () => NAMES });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string, more = {}) => expect.objectContaining({ code, ...more });
  const agent = (id: string) => ({ kind: 'agent', id }) as const;
  const person = (id: string) => ({ kind: 'person', id }) as const;
  const hire = async (name: string, role = '') =>
    (await here((tx) => work.saveAgent(tx, { owner: 'ann', definition: { name, role } }))).id;
  const save = (
    definition: Partial<TeamDefinition> & { name: string },
    more: { id?: string; parent?: string | null } = {},
  ) => here((tx) => work.saveTeam(tx, { definition, ...more }));
  const role = (name: string, who: string | null = null, does = '') => ({
    id: randomUUID(),
    name,
    does,
    who,
  });
  const give = (
    fact: string,
    holder: ReturnType<typeof agent | typeof person>,
    at: { id?: string; team?: string | null; role?: string | null } = {},
  ) =>
    here((tx) =>
      work.saveAttribution(tx, {
        ...at,
        definition: {
          name: `Do ${fact}`,
          purpose: 'Do it.',
          holder,
          wake: { facts: ['message'] },
          result: { fact, fields: [{ kind: 'text', key: 'what', label: 'What' }] },
          rights: {},
        },
      }),
    );
  const held = async (id: string) =>
    (await here((tx) => work.attributions(tx))).find((a) => a.id === id)!;
  const found = async (id: string) =>
    (await here((tx) => work.teams(tx))).find((g) => g.id === id)!;

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    [lia, max] = [await hire('Lia', 'writes'), await hire('Max')];
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('1 and 3. keeps who leads, the roles, the aim; all of them members', async () => {
    const top = await save({ name: 'Top', members: [person('ann')], lead: 'ann' });
    const roles = [role('Words', lia, 'Says it plainly.'), role('Later')];
    const objective = { text: 'Be known', now: 3, target: 10, unit: 'reviews', by: '2027-12-31' };
    const { id } = await save(
      { name: 'Marks', members: [agent(lia)], lead: lia, roles, objective },
      { parent: top.id },
    );
    expect(await found(id)).toMatchObject({
      parent: top.id,
      definition: { lead: lia, roles, objective },
    });
    await expect(save({ name: 'A', members: [agent(lia)], lead: max })).rejects.toEqual(
      coded('not_a_member'),
    );
    await expect(save({ name: 'A', roles: [role('x', 'ann')] })).rejects.toEqual(
      coded('not_a_member'),
    );
    const twice = role('x');
    await expect(save({ name: 'A', roles: [twice, twice] })).rejects.toEqual(coded('bad_request'));
    // Saved again without a word of what is above: it stays there.
    await save({ name: 'Marks', members: [agent(lia)] }, { id });
    expect((await found(id)).parent).toBe(top.id);
  });

  it('2. never depends on itself, even when two people decide at once', async () => {
    const [a, b, c] = [
      await save({ name: 'A1' }),
      await save({ name: 'B1' }),
      await save({ name: 'C1' }),
    ];
    await expect(save({ name: 'A1' }, { id: a.id, parent: a.id })).rejects.toEqual(
      coded('team_circle'),
    );
    await save({ name: 'B1' }, { id: b.id, parent: a.id });
    await save({ name: 'C1' }, { id: c.id, parent: b.id });
    await expect(save({ name: 'A1' }, { id: a.id, parent: c.id })).rejects.toEqual(
      coded('team_circle'),
    );
    await save({ name: 'B1' }, { id: b.id, parent: null });
    await save({ name: 'C1' }, { id: c.id, parent: null });
    const both = await Promise.allSettled([
      save({ name: 'B1' }, { id: b.id, parent: c.id }),
      save({ name: 'C1' }, { id: c.id, parent: b.id }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(save({ name: 'Z' }, { parent: randomUUID() })).rejects.toEqual(
      coded('team_unknown'),
    );

    // 6. Those below go to the one above.
    await save({ name: 'B1' }, { id: b.id, parent: a.id });
    await save({ name: 'C1' }, { id: c.id, parent: b.id });
    await here((tx) => work.removeTeam(tx, b.id));
    expect((await found(c.id)).parent).toBe(a.id);
  });

  it('4, 5 and 7. what a role answers for follows it, and is never left to no one', async () => {
    const words = role('Words', lia);
    const members = [agent(lia), agent(max), person('ann')];
    const { id } = await save({ name: 'Shop', members, roles: [words] });
    const job = await give('words', agent(lia), { team: id, role: words.id });
    expect(job).toMatchObject({ team: id, role: words.id });
    await expect(give('others', agent(max), { team: id, role: words.id })).rejects.toEqual(
      coded('role_held_by_other'),
    );
    await expect(give('others', person('bob'), { team: id })).rejects.toEqual(
      coded('holder_outside_team'),
    );

    // Handed over: the next work goes to the new one, and its history stays.
    await save({ name: 'Shop', members, roles: [{ ...words, who: max }] }, { id });
    expect(await held(job.id)).toMatchObject({
      version: 2,
      role: words.id,
      definition: { holder: agent(max) },
    });
    const talk = await here((tx) => work.openCase(tx, { title: 'x', by: person('ann') }));
    await here((tx) =>
      work.publish(tx, {
        case: talk.id,
        name: 'message',
        values: { what: 'x' },
        by: person('ann'),
      }),
    );
    expect(
      (await here((tx) => work.story(tx, talk.id))).runs.filter((r) => r.attribution === job.id),
    ).toEqual([expect.objectContaining({ agent: max, attributionVersion: 2 })]);

    const about = { details: { attribution: 'Do words' } };
    await expect(
      save({ name: 'Shop', members, roles: [{ ...words, who: null }] }, { id }),
    ).rejects.toEqual(coded('role_in_charge', about));
    await expect(save({ name: 'Shop', members: [agent(lia)], roles: [] }, { id })).rejects.toEqual(
      coded('member_in_charge', about),
    );
    // Without the role, whoever does it goes on.
    await save({ name: 'Shop', members, roles: [] }, { id });
    expect(await held(job.id)).toMatchObject({
      team: id,
      role: null,
      definition: { holder: agent(max) },
    });

    // Given to someone of no team: it leaves this one. Kept as it is when nothing changes.
    await give('words', person('bob'), { id: job.id });
    expect((await held(job.id)).team).toBe(null);
    await give('words', person('ann'), { id: job.id, team: id });
    await give('words', person('ann'), { id: job.id });
    expect((await held(job.id)).team).toBe(id);
    await here((tx) => work.removeTeam(tx, id));
    expect(await held(job.id)).toMatchObject({ team: null, role: null });
  });

  it('frees the roles of who leaves', async () => {
    const eva = await hire('Eva');
    const roles = [role('Free', eva)];
    const { id } = await save({ name: 'Leaving', members: [agent(eva)], lead: eva, roles });
    await here((tx) => work.removeAgent(tx, eva));
    expect((await found(id)).definition).toMatchObject({
      members: [],
      lead: null,
      roles: [{ name: 'Free', who: null }],
    });
  });

  it('8. an agent knows its role, who leads, what is aimed at, and whom to turn to', async () => {
    const top = await save({ name: 'Board' });
    const [mine, hers] = [role('Pictures', max, 'One picture a week.'), role('Decides', 'ann')];
    const { id } = await save(
      {
        name: 'Studio',
        purpose: 'Be seen.',
        members: [agent(max), person('ann')],
        lead: 'ann',
        roles: [mine, hers],
        objective: { text: 'Be known', now: 3, target: 10, unit: 'reviews', by: '2027-12-31' },
      },
      { parent: top.id },
    );
    await give('choice', person('ann'), { team: id, role: hers.id });
    const talk = await here((tx) => work.open(tx, { by: person('ann'), with: [agent(max)] }));
    await here((tx) => work.say(tx, { case: talk.id, actor: person('ann'), text: 'x' }));
    const got = await inSystem(db, (tx) => work.claim(tx, 'ann'));
    const { told, all } = await here(async (tx) => {
      const now = await work.current(tx, got!.run.id);
      return {
        told: await tools.brief(tx, now, '2026-01-01', 'English'),
        all: JSON.parse((await tools.call(tx, now, 'list_teams', {})).text),
      };
    });
    for (const part of [
      'It is part of: Board.',
      'What it aims at: Be known (3 of 10 reviews now), by 2027-12-31.',
      'Your role in it: Pictures. One picture a week.',
      'Led by: Ann.',
      'With you: Ann (person, Decides).',
      'Who answers for what: Do choice: Ann.',
    ])
      expect(told).toContain(part);
    expect(all.find((g: { name: string }) => g.name === 'Studio')).toMatchObject({
      part_of: 'Board',
      led_by: 'Ann',
      roles: [
        { name: 'Pictures', held_by: 'Max' },
        { name: 'Decides', held_by: 'Ann' },
      ],
      answers_for: [{ name: 'Do choice', held_by: 'Ann' }],
    });
  });
});
