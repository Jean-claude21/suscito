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
import { afterAll, beforeAll, expect, it, describe } from 'vitest';
import { createTools, createWork, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('teams', () => {
  let test: TestDatabase;
  let db: Database;
  const base = createBase();
  const work = createWork({ base });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const hire = (name: string, role = '') =>
    here((tx) => work.saveAgent(tx, { owner: 'jean', definition: { name, role } }));
  const coded = (code: string) => expect.objectContaining({ code });

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  /** What this agent is told when someone talks to it. */
  async function told(agent: string) {
    const { id } = await here((tx) =>
      work.open(tx, {
        by: { kind: 'person', id: 'jean' },
        with: [{ kind: 'agent', id: agent }],
      }),
    );
    await here((tx) =>
      work.say(tx, { case: id, actor: { kind: 'person', id: 'jean' }, text: 'x' }),
    );
    const got = await inSystem(db, (tx) => work.claim(tx, 'jean'));
    const text = await here(async (tx) =>
      tools.instructions(tx, await work.current(tx, got!.run.id), '2026-01-01', 'English'),
    );
    await here((tx) => work.finish(tx, got!.run.id, { how: 'done' }));
    return text;
  }

  it('gives its purpose, its skills and its other agents to each of its agents, to no other', async () => {
    const [lia, max, out] = await Promise.all([
      hire('Lia', 'writes'),
      hire('Max', 'draws'),
      hire('Zoe'),
    ]);
    const member = (id: string) => ({ kind: 'agent', id }) as const;
    const tone = await here((tx) =>
      work.saveSkill(tx, { name: 'Tone', about: 'Before writing.', text: 'Never shout.' }),
    );
    const definition = {
      name: 'Words',
      purpose: 'Say it plainly.',
      members: [member(lia.id), member(max.id), member(lia.id), { kind: 'person', id: 'jean' }],
      skills: [tone.id, randomUUID()],
    } as const;
    const team = await here((tx) =>
      work.saveTeam(tx, {
        definition: {
          ...definition,
          members: [...definition.members],
          skills: [...definition.skills],
        },
      }),
    );
    expect(team.definition.members).toHaveLength(3);
    const text = await told(lia.id);
    for (const part of [
      'Words',
      'Say it plainly.',
      '- Tone: Before writing.',
      'Max (agent, draws)',
    ])
      expect(text).toContain(part);
    // The method is opened when it serves, never told each time.
    expect(text).not.toContain('Never shout.');
    expect(await told(out.id)).not.toContain('Tone');

    // Two teams never bear the same name, and one is made of agents that are there.
    await expect(
      here((tx) => work.saveTeam(tx, { definition: { name: 'words' } })),
    ).rejects.toEqual(coded('name_taken'));
    await expect(
      here((tx) =>
        work.saveTeam(tx, { definition: { name: 'Else', members: [member(randomUUID())] } }),
      ),
    ).rejects.toEqual(coded('agent_unknown'));

    // Who leaves the company leaves the team.
    const ranks = async () =>
      new Map((await here((tx) => work.agents(tx))).map((a) => [a.id, a.rank]));
    const before = await ranks();
    await here((tx) => work.removeAgent(tx, max.id));
    // The others keep the face they had.
    before.delete(max.id);
    expect(await ranks()).toEqual(before);
    const [left] = await here((tx) => work.teams(tx));
    expect(left!.definition.members.map((m) => m.id)).toEqual([lia.id, 'jean']);

    // Another space sees nothing of it, and cannot take it away.
    expect(await inSpace(db, randomUUID(), (tx) => work.teams(tx))).toEqual([]);
    await expect(inSpace(db, randomUUID(), (tx) => work.removeTeam(tx, team.id))).rejects.toEqual(
      coded('team_unknown'),
    );
    await here((tx) => work.removeTeam(tx, team.id));
    expect(await told(lia.id)).not.toContain('Say it plainly.');
  });

  it('reads an agent and a team written before some settings existed', async () => {
    await here(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into agents (space_id, name, definition, owner)
         values (kete_space(), 'Old', '{"name": "Old"}', 'jean') returning id`,
      );
      await tx.query(
        `insert into teams (space_id, name, definition) values (kete_space(), 'Old', '{"name": "Old"}')`,
      );
      const { definition } = await work.agent(tx, rows[0]!.id);
      expect(definition).toMatchObject({ thinks: {}, skills: [], access: { level: 'write' } });
      expect((await work.agents(tx)).at(-1)!.definition).toEqual(definition);
      expect((await work.teams(tx)).at(-1)!.definition).toMatchObject({ members: [], skills: [] });
    });
  });

  it('lists what given agents talked about or worked on, and who began it', async () => {
    const [ann, bob] = await Promise.all([hire('Ann'), hire('Bob')]);
    await told(ann.id);
    const of = (id: string) => here((tx) => work.cases(tx, { agents: [id], kind: 'talk' }));
    expect(await of(ann.id)).toEqual([
      expect.objectContaining({ agent: ann.id, by: { kind: 'person', id: 'jean' } }),
    ]);
    expect(await of(bob.id)).toEqual([]);
  });
});
