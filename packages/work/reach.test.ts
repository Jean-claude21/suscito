import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase, reachOf } from '@kete/base';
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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ASIDE,
  createTools,
  createWork,
  type Limit,
  type Signal,
  type TeamDefinition,
  WORK_MIGRATIONS,
} from './index.ts';

const url = testDatabaseUrl();
const [ANN, BOB, EVE] = [randomUUID(), randomUUID(), randomUUID()];
const NAMES = new Map([
  [ANN, 'Ann'],
  [BOB, 'Bob'],
  [EVE, 'Eve'],
]);

describe.skipIf(!url)('how far an agent sees', () => {
  let test: TestDatabase;
  let db: Database;
  let nora: string;
  const limits = new Map<string, Limit>();
  const signals: Signal[] = [];
  const base = createBase({ outside: async () => [] });
  const work = createWork({
    base,
    limits: async () => limits,
    tell: (_, s) => void signals.push(s),
    peopleNames: async () => NAMES,
    people: async () => [...NAMES].map(([id, name]) => ({ id, name })),
  });
  const tools = createTools(work, base);
  const space = randomUUID();
  const here = <T>(f: (tx: Scoped) => Promise<T>, viewer?: string) =>
    inSpace(
      db,
      space,
      f,
      viewer
        ? {
            viewer,
            reach: JSON.stringify({
              ...JSON.parse(reachOf(limits.get(viewer)?.access ?? { level: 'manage' }) ?? '{}'),
              ...(limits.get(viewer) && { cases: limits.get(viewer)!.cases }),
            }),
          }
        : {},
    );
  const person = (id: string) => ({ kind: 'person', id }) as const;
  const [bills, clients] = [randomUUID(), randomUUID()];
  let oak: string, house: string;
  const all: Access = { level: 'manage' };
  const may = (id: string, models: Access['models'], cases: Limit['cases'] = 'write') =>
    limits.set(id, { access: { level: 'write', me: id, models }, cases });

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    const title = { kind: 'text', key: 'title', label: 'Name' } as const;
    const who = { kind: 'who', key: 'by', label: 'By' } as const;
    const made = await here((tx) =>
      base.write(tx, all, {
        actor: person(ANN),
        via: 'app',
        ops: [
          { kind: 'model.create', id: bills, name: 'Bill', fields: [title, who] },
          { kind: 'model.create', id: clients, name: 'Client', fields: [title] },
          { kind: 'record.create', model: bills, values: { title: 'Oak bill' } },
          { kind: 'record.create', model: clients, values: { title: 'Oak house' } },
        ],
      }),
    );
    [oak, house] = [made.effects[2]!.id, made.effects[3]!.id];
    nora = (
      await here((tx) =>
        work.saveAgent(tx, {
          owner: ANN,
          definition: { name: 'Nora', access: { level: 'write' } },
        }),
      )
    ).id;
    may(BOB, { [bills]: { see: false } });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  const ask = (talk: string, who: string, text: string) =>
    here((tx) => work.say(tx, { case: talk, actor: person(who), text }), who);
  const claim = async () => (await inSystem(db, (tx) => work.claim(tx, ANN)))!;
  const use = (run: string, name: string, given: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run), name, given));
  const end = (run: string, said: string) =>
    here((tx) => work.finish(tx, run, { how: 'done', said }));
  const group = async (...ids: string[]) =>
    (
      await here(
        (tx) =>
          work.open(tx, {
            by: person(ANN),
            with: [...ids.map(person), { kind: 'agent', id: nora }],
            title: 'Shop',
            group: true,
          }),
        ANN,
      )
    ).id;
  const told = (talk: string, who: string) => here((tx) => work.story(tx, talk), who);

  it('gives nobody more than they see themselves', async () => {
    const talk = await here(
      (tx) =>
        work.open(tx, { by: person(BOB), with: [{ kind: 'agent', id: nora }], title: 'Bills' }),
      BOB,
    );
    await ask(talk.id, BOB, 'Show me the bills');
    const { run } = await claim();
    expect((await use(run.id, 'describe_models')).text).not.toContain('Bill');
    expect((await use(run.id, 'search_records', { text: 'oak' })).text).not.toContain(oak);
    await expect(use(run.id, 'read_record', { record: oak })).rejects.toMatchObject({
      code: 'record_unknown',
    });
    await expect(use(run.id, 'list_records', { model: bills })).rejects.toMatchObject({
      code: 'model_unknown',
    });
    const brief = await here(async (tx) =>
      tools.brief(tx, await work.current(tx, run.id), 'today', 'English'),
    );
    expect(brief).not.toContain('Bill"');
    // What they may see comes as before.
    expect((await use(run.id, 'read_record', { record: house })).text).toContain('Oak house');
    await end(run.id, 'You do not see them.');
  });

  it('answers in private when someone there may not see it', async () => {
    const talk = await group(BOB);
    await ask(talk, ANN, '@Nora how much on the oak bill?');
    const { run } = await claim();
    // Nothing closed was read yet: it stays where it is.
    expect((await use(run.id, 'read_record', { record: house })).text).not.toContain(ASIDE);
    expect((await use(run.id, 'read_record', { record: oak })).text).toContain(ASIDE);
    const now = await here((tx) => work.current(tx, run.id));
    expect(now.case).toMatchObject({ private: true, agent: nora });
    expect(now.run).toMatchObject({ asideOf: talk, asker: ANN });
    expect(tools.list(now).map((t) => t.name)).not.toContain('stay_silent');
    // Once only: it is already alone with them.
    expect((await use(run.id, 'list_records', { model: bills })).text).not.toContain(ASIDE);
    signals.length = 0;
    await end(run.id, 'It is 120.');
    expect(signals).toContainEqual(expect.objectContaining({ kind: 'said', to: [ANN] }));

    const there = await told(talk, BOB);
    expect(there.messages.at(-1)).toMatchObject({
      text: '',
      actor: { id: nora },
      aside: { to: ANN, talk: now.case.id, models: [bills] },
    });
    expect(JSON.stringify(there)).not.toContain('It is 120');
    await expect(told(now.case.id, BOB)).rejects.toMatchObject({ code: 'case_unknown' });
    const own = await told(now.case.id, ANN);
    expect(own.messages.map((m) => m.text)).toEqual([
      '@Nora how much on the oak bill?',
      'It is 120.',
    ]);
  });

  it('stays in the group when all may see it, and when it is the record they speak of', async () => {
    const talk = await group();
    await ask(talk, ANN, '@Nora the oak bill?');
    const { run } = await claim();
    expect((await use(run.id, 'read_record', { record: oak })).text).not.toContain(ASIDE);
    await end(run.id, 'Here.');
    expect((await told(talk, ANN)).messages.at(-1)!.text).toBe('Here.');

    const on = await here((tx) => work.open(tx, { by: person(ANN), record: oak }), ANN);
    await ask(on.id, ANN, '@Nora what is it?');
    const { run: second } = await claim();
    // Bob does not see this record: he is not among those who read here.
    expect((await use(second.id, 'list_records', { model: bills })).text).not.toContain(ASIDE);
    await end(second.id, 'A bill.');
    await expect(told(on.id, BOB)).rejects.toMatchObject({ code: 'case_unknown' });
  });

  it('neither shows nor calls an agent that cannot see the record a talk is about', async () => {
    const sorted: string[] = [];
    const reader = createWork({
      base,
      limits: async () => limits,
      reads: true,
      tell: (_, s) => void (s.kind === 'to_route' && sorted.push(s.message)),
      peopleNames: async () => NAMES,
      people: async () => [],
    });
    const { id: blind } = await here((tx) =>
      work.saveAgent(tx, {
        owner: ANN,
        definition: {
          name: 'Max',
          access: { level: 'write', models: { [bills]: { see: false } } },
        },
      }),
    );
    const on = await here((tx) => work.open(tx, { by: person(ANN), record: oak }), ANN);
    const said = await here(
      (tx) => reader.say(tx, { case: on.id, actor: person(ANN), text: 'Is it paid?' }),
      ANN,
    );
    expect(sorted).toEqual([said.id]);
    const reading = await here((tx) => reader.reading(tx, said.id));
    expect(reading!.candidates.map((c) => c.id)).toEqual([nora]);
    const because = { kind: 'job' as const, name: 'Bills' };
    await here((tx) => reader.route(tx, said.id, { to: 'here', who: [{ id: blind, because }] }));
    expect(await claim()).toBeNull();
  });

  it('knows whose record it is among those one sees only in part', async () => {
    may(EVE, { [bills]: { own: true } });
    const talk = await group(EVE);
    const hers = await here((tx) =>
      base.write(tx, all, {
        actor: person(ANN),
        via: 'app',
        ops: [{ kind: 'record.create', model: bills, values: { title: 'Pine bill', by: EVE } }],
      }),
    );
    await ask(talk, ANN, '@Nora the pine bill?');
    const { run } = await claim();
    const read = await use(run.id, 'read_record', { record: hers.effects[0]!.id });
    expect(read.text).not.toContain(ASIDE);
    expect((await use(run.id, 'summarize_records', { model: bills })).text).toContain(ASIDE);
    await end(run.id, 'Two.');

    // Asked by her: hers alone are read, and what is made for her is hers.
    const alone = await here(
      (tx) => work.open(tx, { by: person(EVE), with: [{ kind: 'agent', id: nora }], title: 'x' }),
      EVE,
    );
    await ask(alone.id, EVE, 'Add a bill');
    const { run: next } = await claim();
    const count = JSON.parse((await use(next.id, 'summarize_records', { model: bills })).text);
    expect(count.total.count).toBe(1);
    await use(next.id, 'save_record', { model: bills, values: { title: 'Elm bill' } });
    const list = await here((tx) => base.list(tx, limits.get(EVE)!.access, { model: bills }));
    expect(list.records.map((r) => r.title).sort()).toEqual(['Elm bill', 'Pine bill']);
    await end(next.id, 'Done.');
    limits.delete(EVE);
  });

  it('reads apart the questions of two people who do not see the same', async () => {
    const talk = await group(BOB, EVE);
    await ask(talk, ANN, '@Nora the bills?');
    await ask(talk, EVE, '@Nora and the clients?');
    await ask(talk, BOB, '@Nora and for me?');
    const { runs } = await told(talk, ANN);
    expect(runs.map((r) => r.asker)).toEqual([ANN, BOB]);
    for (let i = 0; i < 2; i++) await end((await claim()).run.id, 'ok');
  });

  it('is held by what its own teams may see', async () => {
    may(nora, { [bills]: { see: false } });
    const talk = await here(
      (tx) => work.open(tx, { by: person(ANN), with: [{ kind: 'agent', id: nora }], title: 'x' }),
      ANN,
    );
    await ask(talk.id, ANN, 'The bills?');
    const { run } = await claim();
    await expect(use(run.id, 'list_records', { model: bills })).rejects.toMatchObject({
      code: 'model_unknown',
    });
    await end(run.id, 'I do not see them.');
    // Named on a record it may not see, it is not called there.
    const on = await here((tx) => work.open(tx, { by: person(ANN), record: oak }), ANN);
    await ask(on.id, ANN, '@Nora?');
    expect(await inSystem(db, (tx) => work.claim(tx, ANN))).toBeNull();
    limits.delete(nora);
  });

  it('hides the cases, and the changes put to others, from who may not see them', async () => {
    const matter = await here((tx) => work.openCase(tx, { title: 'A matter', by: person(ANN) }));
    const change = await here((tx) =>
      base.write(tx, all, {
        actor: { kind: 'agent', id: nora },
        via: 'agent',
        propose: true,
        ops: [{ kind: 'record.update', record: oak, values: { title: 'Oak bill 2' } }],
      }),
    );
    const asked = await here((tx) => work.askChange(tx, ANN, change));
    const titles = (who: string) =>
      here(async (tx) => (await work.cases(tx, { kind: 'case' })).map((c) => c.title), who);
    expect(await titles(BOB)).toEqual(['A matter']);
    await expect(here((tx) => work.request(tx, asked.id), BOB)).rejects.toMatchObject({
      code: 'request_unknown',
    });
    expect((await here((tx) => work.request(tx, asked.id), ANN)).id).toBe(asked.id);
    may(BOB, { [bills]: { see: false } }, 'none');
    expect(await titles(BOB)).toEqual([]);
    await expect(told(matter.id, BOB)).rejects.toMatchObject({ code: 'case_unknown' });
    may(BOB, { [bills]: { see: false } });
  });

  it('keeps the talk of a team among its members', async () => {
    const definition: TeamDefinition = {
      name: 'Accounts',
      about: '',
      instructions: '',
      members: [person(ANN), { kind: 'agent', id: nora }],
      lead: null,
      roles: [],
      objective: null,
    } as never;
    const team = await here((tx) => work.saveTeam(tx, { definition }));
    const talk = await here((tx) => work.open(tx, { by: person(ANN), team: team.id }), ANN);
    await ask(talk.id, ANN, '@Nora the bills?');
    const { run } = await claim();
    // Bob is not there: no need to go aside.
    expect((await use(run.id, 'list_records', { model: bills })).text).not.toContain(ASIDE);
    await end(run.id, 'One.');
    await expect(told(talk.id, BOB)).rejects.toMatchObject({ code: 'case_unknown' });
  });
});
