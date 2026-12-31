import { randomUUID } from 'node:crypto';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  runMigrations,
  type Scoped,
} from '@kete/core';
import { createTestDatabase, type TestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Access,
  BASE_MIGRATIONS,
  type Condition,
  covers,
  createBase,
  narrow,
  type OpInput,
  reachOf,
} from './index.ts';

const url = testDatabaseUrl();
const all: Access = { level: 'manage' };
const [PAUL, AWA, NORA, X] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const paul = { kind: 'person', id: PAUL } as const;
const awa = { kind: 'person', id: AWA } as const;
const nora = { kind: 'agent', id: NORA } as const;

describe('accesses together', () => {
  const m = 'm';
  it('gives what both have, never more', () => {
    const wide: Access = { level: 'manage' };
    const reads: Access = { level: 'read', models: { m: { hidden: ['pay'] } } };
    const closed: Access = {
      level: 'write',
      rest: { see: false },
      models: { m: { own: true } },
      me: 'p',
    };
    expect(narrow(wide, reads)).toMatchObject({
      level: 'read',
      models: { m: { hidden: ['pay'] } },
    });
    const both = narrow(reads, closed);
    expect(both).toMatchObject({
      level: 'read',
      me: 'p',
      models: { m: { own: true, hidden: ['pay'] } },
      rest: { see: false },
    });
    // Two people who see only their own have nothing sure in common.
    expect(narrow(closed, { ...closed, me: 'other' }).models!.m).toMatchObject({ see: false });
  });
  it('tells when what one sees, another may not', () => {
    const own: Access = { level: 'write', models: { m: { own: true } }, me: 'p' };
    expect(covers(all, own, m)).toBe(true);
    expect(covers(own, all, m)).toBe(false);
    expect(covers(own, own, m)).toBe(true);
    expect(covers({ ...own, me: 'q' }, own, m)).toBe(false);
    expect(covers({ level: 'read', models: { m: { hidden: ['pay'] } } }, all, m)).toBe(false);
    expect(covers({ level: 'read' }, all, m)).toBe(true);
    expect(reachOf(all)).toBeNull();
  });
});

describe.skipIf(!url)('reach', () => {
  let test: TestDatabase;
  let db: Database;
  const space = randomUUID();
  const base = createBase({ outside: async () => [] });
  const [deals, clients, pay] = [randomUUID(), randomUUID(), randomUUID()];
  const own: Access = {
    level: 'write',
    me: PAUL,
    models: { [deals]: { own: true } },
    rest: { see: false },
  };
  const as = <T>(job: (tx: Scoped) => Promise<T>) => inSpace(db, space, job);
  const no = (code: string) => expect.objectContaining({ code });
  const write = (
    ops: OpInput[],
    actor: typeof paul | typeof awa | typeof nora = awa,
    access = all,
    owner?: string,
  ) => as((tx) => base.write(tx, access, { actor, via: 'app', ops, ...(owner && { owner }) }));
  const make = async (
    model: string,
    values: Record<string, unknown>,
    ...rest: [actor?: typeof paul | typeof awa | typeof nora, access?: Access, owner?: string]
  ) => (await write([{ kind: 'record.create', model, values }], ...rest)).effects[0]!.id;

  let mine: string, named: string, theirs: string, byAgent: string, client: string;
  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS]);
    const title = { kind: 'text', key: 'title', label: 'Name' } as const;
    await write([
      { kind: 'model.create', id: clients, name: 'Client', fields: [title] },
      {
        kind: 'model.create',
        id: deals,
        name: 'Deal',
        fields: [
          title,
          { kind: 'who', key: 'by', label: 'By' },
          { kind: 'who', key: 'team', label: 'Team', multiple: true },
          { kind: 'number', key: 'size', label: 'Size' },
          { kind: 'text', key: 'code', label: 'Code', unique: true },
          { kind: 'link', key: 'client', label: 'Client', model: clients },
        ],
      },
      { kind: 'model.create', id: pay, name: 'Pay', fields: [title] },
    ]);
    client = await make(clients, { title: 'House of oak' });
    mine = await make(deals, { title: 'Oak table', size: 1, code: 'A1' }, paul);
    named = await make(deals, { title: 'Oak bench', size: 2, team: [X, PAUL], client });
    theirs = await make(deals, { title: 'Oak stair', size: 4, by: AWA, code: 'B2', client });
    byAgent = await make(deals, { title: 'Oak door', size: 8 }, nora, all, PAUL);
    await make(pay, { title: 'Oak pay' });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  it('shows their own records only, wherever records are read', async () => {
    const theirsOnly = [mine, named, byAgent].sort();
    const seen = await as(async (tx) => ({
      list: (await base.list(tx, own, { model: deals })).records.map((r) => r.id),
      count: await base.count(tx, own, { model: deals }),
      sum: await base.summary(tx, own, { model: deals, measure: { of: 'sum', field: 'size' } }),
      found: (await base.search(tx, own, 'oak')).map((r) => r.id),
      models: (await base.models(tx, own)).map((m) => m.name),
      many: [
        ...(await base.linked(
          tx,
          { ...all, me: PAUL, models: { [deals]: { own: true } } },
          client,
        )),
      ],
    }));
    expect(seen.list.sort()).toEqual(theirsOnly);
    expect(seen.count).toBe(3);
    expect(seen.sum.total.value).toBe('11');
    expect(seen.found.sort()).toEqual(theirsOnly);
    expect(seen.models).toEqual(['Deal']);
    expect(seen.many).toMatchObject([{ count: 1, records: [{ id: named }] }]);
    for (const id of [theirs, client])
      await expect(as((tx) => base.get(tx, own, id))).rejects.toEqual(no('record_unknown'));
    await expect(as((tx) => base.list(tx, own, { model: pay }))).rejects.toEqual(
      no('model_unknown'),
    );
  });

  it('counts several filters at once, each within what they see', async () => {
    const of = [
      [],
      [{ field: 'by', is: 'equal', value: 'me' }],
      [{ field: 'team', is: 'contains', value: 'me' }],
      [
        { field: 'size', is: 'over', value: 1 },
        { field: 'size', is: 'under', value: 4 },
      ],
    ] as Condition[][];
    const ask = (access: Access, more: object = {}) =>
      as((tx) => base.counts(tx, access, { model: deals, of, asker: { me: PAUL }, ...more }));
    expect(await ask(own)).toEqual([3, 0, 1, 1]);
    expect((await ask(all))[0]).toBe(4);
    // What is common to all narrows each of them.
    expect(await ask(own, { where: [{ field: 'title', is: 'contains', value: 'bench' }] })).toEqual(
      [1, 0, 1, 1],
    );
    const hidden = { ...own, models: { [deals]: { own: true, hidden: ['size'] } } };
    const gone = { of: [[{ field: 'gone', is: 'filled' }]] };
    await expect(ask(hidden)).rejects.toEqual(no('unknown_field'));
    await expect(ask(all, gone)).rejects.toEqual(no('unknown_field'));
    await expect(ask(own, { model: pay })).rejects.toEqual(no('model_unknown'));
  });

  it('writes in their own records only, and undoes only there', async () => {
    const change = (record: string) =>
      write([{ kind: 'record.update', record, values: { size: 3 } }], paul, own);
    await change(named);
    await expect(change(theirs)).rejects.toEqual(no('record_unknown'));
    await expect(write([{ kind: 'record.delete', record: theirs }], paul, own)).rejects.toEqual(
      no('record_unknown'),
    );
    const other = await write([{ kind: 'record.update', record: theirs, values: { size: 5 } }]);
    await expect(as((tx) => base.undo(tx, own, other.id, paul))).rejects.toEqual(
      no('change_unknown'),
    );
    const { changes } = await as((tx) => base.history(tx, own));
    const ids = changes.flatMap((c) => c.effects.map((e) => e.id));
    expect(ids).toContain(named);
    expect(ids).not.toContain(theirs);
    expect(ids).not.toContain(client);
    // What they make is theirs, whatever they say of it.
    const made = await write(
      [{ kind: 'record.create', model: deals, values: { title: 'New' }, made: AWA }],
      paul,
      own,
    );
    expect(await as((tx) => base.get(tx, own, made.effects[0]!.id))).toMatchObject({
      values: { title: 'New' },
    });
  });

  it('says that a value is taken without saying by which, and keeps a link it does not see', async () => {
    const taken = write(
      [{ kind: 'record.update', record: mine, values: { code: 'B2' } }],
      paul,
      own,
    );
    await expect(taken).rejects.toMatchObject({
      code: 'not_unique',
      details: { field: 'Code', records: [] },
    });
    const again = write(
      [{ kind: 'record.create', model: deals, values: { title: 'x', code: 'a1' } }],
      paul,
      own,
    );
    await expect(again).rejects.toMatchObject({ details: { records: [{ id: mine }] } });
    await write(
      [{ kind: 'record.update', record: named, values: { title: 'Oak seat' } }],
      paul,
      own,
    );
    expect(await as((tx) => base.get(tx, all, named))).toMatchObject({ values: { client } });
    const lead = write([{ kind: 'record.update', record: mine, values: { client } }], paul, own);
    await expect(lead).rejects.toEqual(no('link_unknown'));
  });

  it('lets one who only reads see their own and change nothing', async () => {
    const reads = { ...own, level: 'read' } as const;
    expect(await as((tx) => base.count(tx, reads, { model: deals }))).toBeGreaterThan(2);
    const change = write(
      [{ kind: 'record.update', record: mine, values: { size: 3 } }],
      paul,
      reads,
    );
    await expect(change).rejects.toEqual(no('not_allowed'));
  });

  it('gives the same answer to the queries of others, by the setting of the viewer', async () => {
    const ids = await inSpace(
      db,
      space,
      async (tx) =>
        (
          await tx.query<{ id: string }>(
            'select id from records where kete_reaches(kete_reach(), model_id, values, made_by)',
          )
        ).rows.map((r) => r.id),
      { viewer: PAUL, reach: reachOf(own) },
    );
    expect(ids).toEqual(expect.arrayContaining([mine, named, byAgent]));
    expect(ids).not.toContain(theirs);
    expect(ids).not.toContain(client);
  });
});
