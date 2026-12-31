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
import { createTools, createWork, type Project, WORK_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('projects', () => {
  let test: TestDatabase;
  let db: Database;
  let max: string;
  const signals: string[] = [];
  const base = createBase();
  const work = createWork({
    base,
    tell: (_, s) => void signals.push(s.kind),
    peopleNames: async (_, ids) => new Map(ids.map((id) => [id, id === 'ann' ? 'Ann' : id])),
  });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const ann = { kind: 'person' as const, id: 'ann' };
  const step = (name: string, who: string | null = null, more = {}) => ({
    id: randomUUID(),
    name,
    who,
    ...more,
  });
  const save = (definition: Record<string, unknown>, id?: string) =>
    here((tx) =>
      work.saveProject(tx, {
        definition: { objective: { text: 'Be there' }, ...definition } as never,
        ...(id ? { id } : {}),
      }),
    );
  const found = async (id: string) =>
    (await here((tx) => work.projects(tx))).find((p) => p.id === id)!;
  const done = (p: Project) => p.definition.steps.filter((s) => s.done).map((s) => s.name);

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    max = (await here((tx) => work.saveAgent(tx, { owner: 'ann', definition: { name: 'Max' } })))
      .id;
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('is kept whole, and never without an aim', async () => {
    const given = {
      name: 'The fair',
      why: 'Meet people.',
      objective: { text: 'Come back with contacts', now: 2, target: 20, unit: 'contacts' },
      members: [
        { ...ann, part: 'Decides' },
        { kind: 'agent', id: max, part: 'Posters' },
      ],
      lead: 'ann',
      steps: [step('Book the stand', 'ann', { by: '2027-02-01' })],
    };
    const { id } = await save(given);
    expect((await found(id)).definition).toMatchObject(given);
    await expect(save({ name: 'x', objective: null })).rejects.toEqual(coded('bad_request'));
    await expect(save({ name: 'the FAIR' })).rejects.toEqual(coded('name_taken'));
    // Seen by its space only.
    expect(await inSpace(db, randomUUID(), (tx) => work.projects(tx))).toEqual([]);
  });

  it('gives nothing to someone who is not in it', async () => {
    const strange = { name: 'Strange', members: [ann] };
    await expect(save({ ...strange, steps: [step('x', 'bob')] })).rejects.toEqual(
      coded('not_a_member'),
    );
    await expect(save({ ...strange, lead: 'bob' })).rejects.toEqual(coded('not_a_member'));
    await expect(
      save({ name: 'x', members: [{ kind: 'agent', id: randomUUID() }] }),
    ).rejects.toEqual(coded('agent_unknown'));
  });

  it('keeps two steps ticked at the same moment, and those ticked while it was edited', async () => {
    const steps = Array.from({ length: 8 }, (_, i) => step(`Step ${i}`));
    const { id, definition } = await save({ name: 'Together', steps });
    await Promise.all(steps.map((s) => here((tx) => work.tickStep(tx, id, s.id, true))));
    expect(done(await found(id))).toHaveLength(8);
    // Written from a screen that had not seen them.
    await save({ ...definition, why: 'Because' }, id);
    expect(done(await found(id))).toHaveLength(8);
    await here((tx) => work.tickStep(tx, id, steps[0]!.id, false));
    expect(done(await found(id))).toHaveLength(7);
    await expect(here((tx) => work.tickStep(tx, id, randomUUID(), true))).rejects.toEqual(
      coded('step_unknown'),
    );
  });

  it('goes on without who leaves', async () => {
    const eva = (
      await here((tx) => work.saveAgent(tx, { owner: 'ann', definition: { name: 'Eva' } }))
    ).id;
    const { id } = await save({
      name: 'Leaving',
      members: [ann, { kind: 'agent', id: eva }],
      lead: 'ann',
      steps: [step('Hers', eva), step('Theirs', 'ann')],
    });
    await here((tx) => work.removeAgent(tx, eva));
    expect((await found(id)).definition).toMatchObject({
      members: [ann],
      lead: 'ann',
      steps: [{ who: null }, { who: 'ann' }],
    });
    await here((tx) => work.leave(tx, 'ann'));
    expect((await found(id)).definition).toMatchObject({ members: [], lead: null });
  });

  it('is told to its agents, who finish their own steps and no other', async () => {
    const [mine, hers] = [step('Draw the poster', max, { by: '2027-02-10' }), step('Pay', 'ann')];
    const { id } = await save({
      name: 'Opening',
      objective: { text: 'Open the doors', by: '2027-05-02' },
      members: [
        { ...ann, part: 'Decides' },
        { kind: 'agent', id: max, part: 'Pictures' },
      ],
      lead: 'ann',
      steps: [mine, hers],
    });
    const over = await save({ name: 'Old', members: [{ kind: 'agent', id: max }], ended: true });
    const talk = await here((tx) => work.open(tx, { by: ann, with: [{ kind: 'agent', id: max }] }));
    await here((tx) => work.say(tx, { case: talk.id, actor: ann, text: 'x' }));
    const got = await inSystem(db, (tx) => work.claim(tx, 'ann'));
    const use = (name: string, raw = {}) =>
      here(async (tx) => tools.call(tx, await work.current(tx, got!.run.id), name, raw));
    const told = await here(async (tx) =>
      tools.brief(tx, await work.current(tx, got!.run.id), '2027-01-01', 'English'),
    );
    for (const part of [
      '# A project you are in: Opening',
      'What it aims at: Open the doors, by 2027-05-02.',
      'Your role in it: Pictures.',
      'Led by: Ann.',
      '- [ ] Draw the poster (you, by 2027-02-10)',
      '- [ ] Pay (Ann)',
    ])
      expect(told).toContain(part);
    expect(told).not.toContain('Old');
    const all = JSON.parse((await use('list_projects')).text) as { id: string }[];
    expect(all.find((p) => p.id === id)).toMatchObject({
      members: [
        { name: 'Ann', role: 'Decides' },
        { name: 'Max', role: 'Pictures' },
      ],
      steps: [{ id: mine.id, done_by: 'Max', done: false }, { id: hers.id }],
    });
    expect(all.find((p) => p.id === over.id)).toMatchObject({ over: true });
    signals.length = 0;
    expect((await use('finish_step', { project: id, step: mine.id })).text).toBe(
      'Opening: 1 of 2 done.',
    );
    expect(signals).toContain('project.moved');
    await expect(use('finish_step', { project: id, step: hers.id })).rejects.toEqual(
      coded('not_allowed'),
    );
    expect(done(await found(id))).toEqual(['Draw the poster']);
  });
});
