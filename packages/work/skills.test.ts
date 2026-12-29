import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { createTools, createWork, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('skills', () => {
  let test: TestDatabase;
  let db: Database;
  const before = mkdtempSync(join(tmpdir(), 'skills-'));
  const work = createWork({ base: createBase() });
  const tools = createTools(work, createBase(), [], undefined, async () => [
    { id: 'f1', name: 'references/sizes.md', program: false },
    { id: 'f2', name: 'labels.py', program: true },
  ]);
  const [space, other] = [randomUUID(), randomUUID()];
  const here = <T>(f: (tx: Scoped) => Promise<T>, at: string = space) => inSpace(db, at, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const old = (at: string, table: string, name: string, skills: object[], gone = false) =>
    here(
      (tx) =>
        tx.query(
          `insert into ${table} (id, space_id, name, definition${table === 'agents' ? ', owner, deleted_at' : ''})
           values ($1, kete_space(), $2, $3${table === 'agents' ? `, 'jean', ${gone ? 'now()' : 'null'}` : ''})`,
          [randomUUID(), name, JSON.stringify({ name, skills })],
        ),
      at,
    );

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    // As it was before skills stood by themselves, with what people had written.
    for (const file of readdirSync(WORK_MIGRATIONS.dir))
      if (file < '0023') cpSync(join(WORK_MIGRATIONS.dir, file), join(before, file));
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, { scope: 'work', dir: before }]);
    const tone = { name: 'Tone', text: 'Never shout.' };
    await old(space, 'agents', 'Lia', [tone, { name: ' Prices ', text: 'By wood.' }]);
    await old(space, 'agents', 'Max', [{ name: 'tone', text: 'Speak low.' }, tone]);
    await old(space, 'agents', 'Zed', []);
    await old(space, 'agents', 'Gone', [{ name: 'Lost', text: 'x' }], true);
    await old(space, 'teams', 'Words', [tone, tone]);
    await old(other, 'teams', 'Words', [tone]);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
    rmSync(before, { recursive: true });
  });

  const agentsByName = async () =>
    Object.fromEntries(
      (await here((tx) => work.agents(tx))).map((a) => [a.definition.name, a] as const),
    );

  it('keeps what was written: each text once, given to the same', async () => {
    const all = await here((tx) => work.skills(tx));
    expect(all.map((s) => [s.name, s.start])).toEqual([
      ['Prices', 'By wood.'],
      ['Tone', 'Never shout.'],
      ['tone 2', 'Speak low.'],
    ]);
    const id = (name: string) => all.find((s) => s.name === name)!.id;
    const { Lia, Max, Zed } = await agentsByName();
    expect(Lia!.definition.skills).toEqual([id('Tone'), id('Prices')]);
    expect(Max!.definition.skills).toEqual([id('tone 2'), id('Tone')]);
    expect(Zed!.definition.skills).toEqual([]);
    const [team] = await here((tx) => work.teams(tx));
    expect(team!.definition.skills).toEqual([id('Tone')]);
    // The same words in another space are another skill.
    const [theirs] = await here((tx) => work.skills(tx), other);
    expect(theirs!.id).not.toBe(id('Tone'));
    await expect(here((tx) => work.skill(tx, theirs!.id))).rejects.toEqual(coded('skill_unknown'));
  });

  it('is corrected once for all, taken back from one, and gone for all', async () => {
    const { Lia, Max } = await agentsByName();
    const [tone] = await here((tx) => work.skills(tx, Lia!.definition.skills.slice(0, 1)));
    await here((tx) => work.saveSkill(tx, { ...tone!, about: 'Before writing.', text: 'Softly.' }));
    expect(await here((tx) => work.skill(tx, tone!.id))).toMatchObject({ text: 'Softly.' });
    await expect(here((tx) => work.saveSkill(tx, { name: 'TONE', text: 'x' }))).rejects.toEqual(
      coded('skill_name_taken'),
    );
    await here((tx) => work.giveSkill(tx, tone!.id, { kind: 'agent', id: Max!.id }, false));
    expect((await agentsByName()).Max!.definition.skills).not.toContain(tone!.id);
    // Given twice, it is there once.
    for (let i = 0; i < 2; i++)
      await here((tx) => work.giveSkill(tx, tone!.id, { kind: 'agent', id: Max!.id }, true));
    expect(
      (await agentsByName()).Max!.definition.skills.filter((s) => s === tone!.id),
    ).toHaveLength(1);
    await expect(
      here((tx) => work.giveSkill(tx, tone!.id, { kind: 'agent', id: randomUUID() }, true)),
    ).rejects.toEqual(coded('agent_unknown'));

    await here((tx) => work.removeSkill(tx, tone!.id));
    const left = await agentsByName();
    expect([...left.Lia!.definition.skills, ...left.Max!.definition.skills]).not.toContain(
      tone!.id,
    );
    // A window left open since does not bring it back.
    const saved = await here((tx) => work.saveAgent(tx, { ...Lia!, definition: Lia!.definition }));
    expect(saved.definition.skills).not.toContain(tone!.id);
  });

  it('tells an agent the names and when to use them, and opens the one it needs', async () => {
    const { Lia, Zed } = await agentsByName();
    const all = await here((tx) =>
      work.saveSkill(tx, {
        name: 'Greet',
        about: 'When someone new writes.',
        text: 'Say **hello**.',
      }),
    );
    await here((tx) => work.giveSkill(tx, all.id, { kind: 'everyone' }, true));
    const at = async (agent: string) => {
      const { id } = await here((tx) =>
        work.open(tx, { by: { kind: 'person', id: 'jean' }, with: [{ kind: 'agent', id: agent }] }),
      );
      await here((tx) =>
        work.say(tx, { case: id, actor: { kind: 'person', id: 'jean' }, text: 'x' }),
      );
      return (await inSystem(db, (tx) => work.claim(tx, 'jean')))!.run.id;
    };
    const run = await at(Lia!.id);
    const told = await here(async (tx) =>
      tools.instructions(tx, await work.current(tx, run), 'today', 'English'),
    );
    expect(told).toContain('- Greet: When someone new writes.');
    // Written before one said when to use it: its first words say it.
    expect(told).toContain('- Prices: By wood.');
    expect(told).not.toContain('hello');
    const open = (run: string, skill: string) =>
      here(async (tx) => tools.call(tx, await work.current(tx, run), 'open_skill', { skill }));
    const opened = await open(run, 'greet');
    expect(opened.text).toContain('Say **hello**.');
    expect(opened.text).toContain('- references/sizes.md: f1');
    expect(opened.text).toMatch(/labels\.py: f2 \(a program: nothing runs it here/);
    await here((tx) => work.finish(tx, run, { how: 'done' }));

    // Another has only what is for everyone.
    const second = await at(Zed!.id);
    expect(await open(second, 'Prices')).toMatchObject({ refused: true });
    await here((tx) => work.finish(tx, second, { how: 'done' }));
    await here((tx) => work.giveSkill(tx, all.id, { kind: 'everyone' }, false));
    const third = await at(Zed!.id);
    // With none, the tool is not there.
    expect(await open(third, 'Greet')).toEqual({
      text: 'There is no such tool here.',
      refused: true,
    });
    await here((tx) => work.finish(tx, third, { how: 'done' }));
  });
});
