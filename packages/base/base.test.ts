import { randomUUID } from 'node:crypto';
import { createDatabase, CORE_MIGRATIONS, type Database, inSpace, runMigrations } from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Access,
  BASE_MIGRATIONS,
  type Change,
  createBase,
  everyRecord,
  type OpInput,
  type WriteRequest,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const jean = { kind: 'person', id: 'jean' } as const;
const nora = { kind: 'agent', id: 'nora' } as const;

describe.skipIf(!url)('base', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let heard: Change[];
  const base = createBase({
    onChange: async (_tx, change) => {
      heard.push(change);
    },
  });
  const say = (ops: OpInput[], more: Partial<WriteRequest> = {}, access = manage) =>
    inSpace(db, space, (tx) => base.write(tx, access, { actor: jean, via: 'app', ops, ...more }));
  const get = (id: string, access = manage) => inSpace(db, space, (tx) => base.get(tx, access, id));
  const refused = (code: string) => expect.objectContaining({ code });

  const people = { id: '', cases: '' };
  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  beforeEach(async () => {
    space = randomUUID();
    heard = [];
    people.id = randomUUID();
    people.cases = randomUUID();
    await say([
      {
        kind: 'model.create',
        id: people.id,
        name: 'Person',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'text', key: 'email', label: 'E-mail', format: 'email' },
          { kind: 'number', key: 'age', label: 'Age' },
          { kind: 'money', key: 'salary', label: 'Salary' },
          { kind: 'choice', key: 'tags', label: 'Tags', options: ['a', 'b', 'c'], multiple: true },
        ],
      },
      {
        kind: 'model.create',
        id: people.cases,
        name: 'Case',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'link', key: 'who', label: 'Who', model: people.id },
        ],
      },
    ]);
    heard = [];
  });
  const add = async (values: Record<string, unknown>, more: Partial<WriteRequest> = {}) => {
    const id = randomUUID();
    const change = await say([{ kind: 'record.create', id, model: people.id, values }], more);
    return { id, change };
  };

  it('writes, reads back and announces', async () => {
    const { id, change } = await add({ title: 'Anne Aubry', salary: '1200' });
    expect(change.state).toBe('applied');
    expect(await get(id)).toMatchObject({
      title: 'Anne Aubry',
      values: { salary: { amount: '1200.00', currency: 'EUR' } },
      sources: { title: { how: 'said' } },
      version: 1,
    });
    expect(heard.map((c) => c.id)).toEqual([change.id]);
  });

  it('writes all of it or nothing', async () => {
    const id = randomUUID();
    await expect(
      say([
        { kind: 'record.create', id, model: people.id, values: { title: 'Kept?' } },
        { kind: 'record.create', model: people.id, values: {} },
      ]),
    ).rejects.toEqual(refused('bad_values'));
    await expect(get(id)).rejects.toEqual(refused('record_unknown'));
    expect(heard).toEqual([]);
  });

  it('keeps spaces apart', async () => {
    const { id } = await add({ title: 'Secret' });
    const other = randomUUID();
    await inSpace(db, other, async (tx) => {
      await expect(base.get(tx, manage, id)).rejects.toEqual(refused('record_unknown'));
      expect(await base.models(tx, manage)).toEqual([]);
      expect(await base.search(tx, manage, 'secret')).toEqual([]);
      expect((await base.history(tx, manage)).changes).toEqual([]);
    });
    await expect(
      inSpace(db, other, (tx) =>
        base.write(tx, manage, {
          actor: jean,
          via: 'app',
          ops: [{ kind: 'record.delete', record: id }],
        }),
      ),
    ).rejects.toEqual(refused('record_unknown'));
  });

  it('makes a proposal wait, then applies exactly what was shown', async () => {
    const { id, change } = await add({ title: 'Anne' }, { actor: nora, propose: true });
    expect(change.state).toBe('proposed');
    expect(change.effects[0]).toMatchObject({ after: { values: { title: 'Anne' } } });
    await expect(get(id)).rejects.toEqual(refused('record_unknown'));
    expect(heard).toEqual([]);
    const decide = (by: typeof jean | typeof nora, access = manage) =>
      inSpace(db, space, (tx) => base.decide(tx, access, change.id, { by, accept: true }));
    await expect(decide(nora)).rejects.toEqual(refused('person_needed'));
    await expect(decide(jean, { level: 'propose' })).rejects.toEqual(refused('not_allowed'));
    expect((await decide(jean)).state).toBe('applied');
    expect((await get(id)).title).toBe('Anne');
    expect(heard).toHaveLength(1);
    await expect(decide(jean)).rejects.toEqual(refused('already_decided'));
  });

  it('refuses to apply a proposal when the record moved since', async () => {
    const { id } = await add({ title: 'Anne', age: 40 });
    const proposal = await say([{ kind: 'record.update', record: id, values: { age: 41 } }], {
      actor: nora,
    });
    expect(proposal.state).toBe('proposed');
    await say([{ kind: 'record.update', record: id, values: { title: 'Anne B.' } }]);
    await expect(
      inSpace(db, space, (tx) => base.decide(tx, manage, proposal.id, { by: jean, accept: true })),
    ).rejects.toEqual(refused('changed_since'));
    expect((await get(id)).values.age).toBe(40);
  });

  it('never lets an agent replace what a person said, nor sign for them', async () => {
    const { id } = await add({ title: 'Anne' });
    const fill = await say(
      [
        {
          kind: 'record.update',
          record: id,
          values: { age: 40 },
          sources: { age: { how: 'confirmed', from: 'mail' } },
        },
      ],
      { actor: nora },
    );
    expect(fill.state).toBe('applied');
    expect((await get(id)).sources.age).toEqual({ how: 'read', from: 'mail' });
    // What it read itself, it may correct.
    const fix = [{ kind: 'record.update', record: id, values: { age: 41 } } as const];
    expect((await say(fix, { actor: nora })).state).toBe('applied');
    const confirm: OpInput[] = [{ kind: 'record.confirm', record: id, keys: ['age'] }];
    await expect(say(confirm, { actor: nora })).rejects.toEqual(refused('person_needed'));
    await say(confirm);
    expect((await get(id)).sources.age).toEqual({ how: 'confirmed' });
    const again = [{ kind: 'record.update', record: id, values: { age: 42 } } as const];
    expect((await say(again, { actor: nora })).state).toBe('proposed');
    expect((await say([{ kind: 'record.delete', record: id }], { actor: nora })).state).toBe(
      'proposed',
    );
  });

  it('undoes in order, and refuses when something came after', async () => {
    const { id, change } = await add({ title: 'Anne' });
    const second = await say([{ kind: 'record.update', record: id, values: { title: 'Anna' } }]);
    const undo = (c: Change) => inSpace(db, space, (tx) => base.undo(tx, manage, c.id, jean));
    await expect(undo(change)).rejects.toEqual(refused('changed_since'));
    expect((await undo(second)).state).toBe('undone');
    expect((await get(id)).title).toBe('Anne');
    await undo(change);
    await expect(get(id)).rejects.toEqual(refused('record_unknown'));
    await expect(undo(change)).rejects.toEqual(refused('not_applied'));
    expect(heard.map((c) => c.state)).toEqual(['applied', 'applied', 'undone', 'undone']);
  });

  it('writes once for one key, even at the same moment', async () => {
    const once = { once: 'case-1/step-1' };
    const all = await Promise.all([1, 2, 3, 4].map(() => add({ title: 'Once' }, once)));
    expect(new Set(all.map((a) => a.change.id)).size).toBe(1);
    const n = await inSpace(db, space, (tx) => base.count(tx, manage, { model: people.id }));
    expect(n).toBe(1);
  });

  it('refuses a write made on an old version', async () => {
    const { id } = await add({ title: 'Anne' });
    const edit = (title: string) =>
      say([{ kind: 'record.update', record: id, values: { title }, expect: 1 }]);
    const done = await Promise.allSettled([edit('A'), edit('B')]);
    expect(done.filter((d) => d.status === 'fulfilled')).toHaveLength(1);
  });

  it('checks where links lead', async () => {
    const who = randomUUID();
    const link = (id: string): OpInput => ({
      kind: 'record.create',
      model: people.cases,
      values: { title: 'Case', who: id },
    });
    await expect(say([link(who)])).rejects.toEqual(refused('link_unknown'));
    // The order inside one write does not matter.
    await say([
      link(who),
      { kind: 'record.create', id: who, model: people.id, values: { title: 'W' } },
    ]);
    await expect(say([{ kind: 'model.delete', model: people.id }])).rejects.toEqual(
      refused('model_in_use'),
    );
  });

  describe('models', () => {
    const fields = async () =>
      (await inSpace(db, space, (tx) => base.models(tx, manage))).find((m) => m.id === people.id)!
        .fields;
    it('keeps the values of a field taken away, and its kind', async () => {
      const { id } = await add({ title: 'Anne', age: 40 });
      const before = await fields();
      const update = (list: object[]) =>
        say([{ kind: 'model.update', model: people.id, fields: list as never }]);
      await update(before.filter((x) => x.key !== 'age'));
      expect((await get(id)).values).not.toHaveProperty('age');
      await expect(
        update([
          ...before.filter((x) => x.key !== 'age'),
          { kind: 'text', key: 'age', label: 'Age' },
        ]),
      ).rejects.toEqual(refused('field_kind_fixed'));
      await update(before);
      expect((await get(id)).values.age).toBe(40);
    });
    it('lets others suggest a shape, not impose it', async () => {
      const change = await say(
        [{ kind: 'model.update', model: people.id, description: 'Someone we know' }],
        { actor: nora },
        { level: 'write' },
      );
      expect(change.state).toBe('proposed');
    });
    it('has one name per thing', async () => {
      const create: OpInput = {
        kind: 'model.create',
        name: ' PERSÓN ',
        fields: [{ kind: 'text', key: 'title', label: 'Name' }],
      };
      await expect(say([create])).rejects.toEqual(refused('name_taken'));
    });
  });

  it('hides a field everywhere', async () => {
    const { id } = await add({ title: 'Anne', salary: 4321 });
    await say([{ kind: 'record.update', record: id, values: { salary: 5432 } }]);
    const access: Access = { level: 'write', models: { [people.id]: { hidden: ['salary'] } } };
    await inSpace(db, space, async (tx) => {
      const all = {
        models: await base.models(tx, access),
        one: await base.get(tx, access, id),
        list: await base.list(tx, access, { model: people.id }),
        search: await base.search(tx, access, '5432'),
        history: await base.history(tx, access, { record: id }),
      };
      expect(JSON.stringify(all)).not.toMatch(/salary|4321|5432/i);
      // Nor can it be guessed by filtering or sorting on it.
      const over = { field: 'salary', is: 'over', value: 1 } as const;
      await expect(base.list(tx, access, { model: people.id, where: [over] })).rejects.toEqual(
        refused('unknown_field'),
      );
      await expect(
        base.list(tx, access, { model: people.id, order: { by: 'salary' } }),
      ).rejects.toEqual(refused('unknown_field'));
      expect(await base.search(tx, manage, '5432')).toHaveLength(1);
    });
    const write = [{ kind: 'record.update', record: id, values: { salary: 1 } } as const];
    await expect(say(write, {}, access)).rejects.toEqual(refused('bad_values'));
    const blind: Access = { level: 'manage', models: { [people.id]: { see: false } } };
    await expect(get(id, blind)).rejects.toEqual(refused('record_unknown'));
  });

  it('reads only for a reader', async () => {
    const reader: Access = { level: 'read' };
    await expect(
      say([{ kind: 'record.create', model: people.id, values: { title: 'X' } }], {}, reader),
    ).rejects.toEqual(refused('not_allowed'));
  });

  it('filters, sorts and pages without losing or repeating anyone', async () => {
    const ops = Array.from({ length: 53 }, (_, i): OpInput => ({
      kind: 'record.create',
      model: people.id,
      values: {
        title: `P${i}`,
        ...(i % 5 ? { age: i % 7 } : {}),
        tags: i % 2 ? ['a', 'b'] : ['c'],
      },
    }));
    await say(ops);
    await inSpace(db, space, async (tx) => {
      for (const order of [undefined, { by: 'age' }, { by: 'age', down: true }, { by: 'title' }]) {
        const seen: string[] = [];
        const ages: (number | undefined)[] = [];
        let after: string | undefined;
        do {
          const page = await base.list(tx, manage, { model: people.id, limit: 10, order, after });
          seen.push(...page.records.map((r) => r.id));
          ages.push(...page.records.map((r) => r.values.age as number | undefined));
          after = page.next ?? undefined;
        } while (after);
        expect(seen).toHaveLength(53);
        expect(new Set(seen).size).toBe(53);
        if (order?.by === 'age') {
          const known = ages.slice(0, 42) as number[];
          expect(known).toEqual([...known].sort((a, b) => (order.down ? b - a : a - b)));
          expect(ages.slice(42).every((a) => a === undefined)).toBe(true);
        }
      }
      const n = (where: object) =>
        base.count(tx, manage, { model: people.id, where: [where as never] });
      expect(await n({ field: 'tags', is: 'contains', value: 'a' })).toBe(26);
      expect(await n({ field: 'tags', is: 'any', value: ['a', 'c'] })).toBe(53);
      expect(await n({ field: 'age', is: 'empty' })).toBe(11);
      expect(await n({ field: 'title', is: 'equal', value: 'p7' })).toBe(1);
      expect(await n({ field: 'title', is: 'contains', value: "'; drop table records; --" })).toBe(
        0,
      );
      await expect(n({ field: 'age', is: 'contains', value: '1' })).rejects.toEqual(
        refused('bad_condition'),
      );
      await expect(base.list(tx, manage, { model: people.id, after: 'garbage' })).rejects.toEqual(
        refused('bad_cursor'),
      );
      let total = 0;
      for await (const page of everyRecord(base, tx, manage, { model: people.id }))
        total += page.length;
      expect(total).toBe(53);
    });
  });

  it('finds without accents or case', async () => {
    await add({ title: 'Éloïse Cœur' });
    const found = await inSpace(db, space, (tx) => base.search(tx, manage, 'eloise coeur'));
    expect(found).toHaveLength(1);
  });

  describe('counting, adding up and sharing out', () => {
    let plan: string;
    const read = (more: object = {}, access = manage) =>
      inSpace(db, space, (tx) => base.summary(tx, access, { model: plan, ...more }));
    const groups = async (more: object) =>
      (await read(more)).groups.map((g) => [...g.keys, g.count, g.value]);
    beforeEach(async () => {
      const id = (plan = randomUUID());
      await say([
        {
          kind: 'model.create',
          id,
          name: 'Content',
          fields: [
            { kind: 'text', key: 'title', label: 'Name' },
            { kind: 'choice', key: 'step', label: 'Step', options: ['idea', 'ready', 'out'] },
            { kind: 'choice', key: 'on', label: 'On', options: ['web', 'mail'], multiple: true },
            { kind: 'date', key: 'day', label: 'Day' },
            { kind: 'date', key: 'at', label: 'At', time: true },
            { kind: 'money', key: 'cost', label: 'Cost' },
            { kind: 'number', key: 'read', label: 'Read' },
            { kind: 'checkbox', key: 'paid', label: 'Paid' },
            { kind: 'who', key: 'who', label: 'Who' },
          ],
        },
        ...[
          {
            title: 'A',
            step: 'out',
            on: ['web', 'mail'],
            day: '2026-12-01',
            cost: '0.10',
            read: 3,
          },
          { title: 'B', step: 'idea', on: ['web'], day: '2026-12-31', cost: '0.20', read: 4 },
          {
            title: 'C',
            step: 'out',
            day: '2027-01-02',
            cost: '1000000000.05',
            at: '2026-12-31T18:30',
          },
          { title: 'D', cost: { amount: '7', currency: 'USD' }, paid: true },
        ].map((values) => ({ kind: 'record.create' as const, model: id, values })),
      ]);
    });

    it('is exact, and never adds up two currencies', async () => {
      const sum = await read({ measure: { of: 'sum', field: 'cost' } });
      expect(sum.total).toEqual({ count: 4, value: '1000000000.35' });
      expect(sum.apart).toBe(1);
      expect((await read({ measure: { of: 'average', field: 'read' } })).total.value).toBe('3.50');
      expect((await read({ measure: { of: 'max', field: 'day' } })).total.value).toBe('2027-01-02');
      expect((await read()).total).toEqual({ count: 4, value: '4' });
      await expect(read({ measure: { of: 'sum', field: 'step' } })).rejects.toEqual(
        refused('bad_measure'),
      );
    });

    it('shares out by choice, in the order they were given, by month and by both', async () => {
      expect(await groups({ parts: [{ by: 'step' }] })).toEqual([
        ['idea', 1, '1'],
        ['out', 2, '2'],
        [null, 1, '1'],
      ]);
      // In several at once: it counts in each.
      expect(await groups({ parts: [{ by: 'on' }] })).toEqual([
        ['web', 2, '2'],
        ['mail', 1, '1'],
        [null, 2, '2'],
      ]);
      expect(
        await groups({
          measure: { of: 'sum', field: 'cost' },
          parts: [{ by: 'day', step: 'month' }, { by: 'step' }],
        }),
      ).toEqual([
        ['2026-12-01', 'idea', 1, '0.20'],
        ['2026-12-01', 'out', 1, '0.10'],
        ['2027-01-01', 'out', 1, '1000000000.05'],
        [null, null, 1, null],
      ]);
      expect(await groups({ parts: [{ by: 'paid' }] })).toEqual([
        ['false', 3, '3'],
        ['true', 1, '1'],
      ]);
      await expect(read({ parts: [{ by: 'step', step: 'month' }] })).rejects.toEqual(
        refused('bad_part'),
      );
      await expect(read({ parts: [{ by: 'read' }] })).rejects.toEqual(refused('bad_part'));
    });

    it('knows what day it is for who asks, bounds included', async () => {
      const titles = (is: string, value: string, field = 'day', day = '2026-12-31') =>
        inSpace(db, space, async (tx) =>
          (
            await base.list(tx, manage, {
              model: plan,
              where: [{ field, is: is as 'from', value }],
              asker: { day },
              order: { by: 'title' },
            })
          ).records.map((r) => r.title),
        );
      expect(await titles('equal', 'month')).toEqual(['A', 'B']);
      expect(await titles('equal', 'week')).toEqual(['B', 'C']);
      expect(await titles('from', 'today')).toEqual(['B', 'C']);
      expect(await titles('until', 'today')).toEqual(['A', 'B']);
      expect(await titles('over', 'today')).toEqual(['C']);
      expect(await titles('under', 'today')).toEqual(['A']);
      expect(await titles('equal', 'today', 'day', '2027-01-02')).toEqual(['C']);
      expect(await titles('not', 'month')).toEqual(['C', 'D']);
      // An hour is inside its day, and compared as an hour when one is given.
      expect(await titles('until', 'today', 'at')).toEqual(['C']);
      expect(await titles('under', '2026-12-31T18:00', 'at')).toEqual([]);
      await expect(titles('from', 'someday')).rejects.toEqual(refused('bad_condition'));
    });

    it('lets no count, group nor measure tell of a hidden field', async () => {
      const hidden: Access = { level: 'read', models: { [plan]: { hidden: ['cost', 'step'] } } };
      for (const more of [
        { measure: { of: 'sum', field: 'cost' } },
        { parts: [{ by: 'step' }] },
        { where: [{ field: 'cost', is: 'over', value: 1 }] },
        { where: [{ field: 'step', is: 'filled' }] },
      ])
        await expect(read(more, hidden)).rejects.toEqual(refused('unknown_field'));
      await expect(read({}, { level: 'read', models: { [plan]: { see: false } } })).rejects.toEqual(
        refused('model_unknown'),
      );
    });
  });

  it('lets an agent move a step on, whoever set it, and nothing else a person wrote', async () => {
    const id = randomUUID();
    const made = await say([
      {
        kind: 'model.create',
        id,
        name: 'Content',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'choice', key: 'at', label: 'At', options: ['todo', 'done'], step: true },
          { kind: 'choice', key: 'for', label: 'For', options: ['web', 'mail'] },
        ],
      },
      { kind: 'record.create', model: id, values: { title: 'A', at: 'todo', for: 'web' } },
    ]);
    const record = made.effects[1]!.id;
    const by = (values: Record<string, string>) =>
      say([{ kind: 'record.update', record, values }], { actor: nora });
    expect((await by({ at: 'done' })).state).toBe('applied');
    expect((await by({ for: 'mail' })).state).toBe('proposed');
    expect((await by({ at: 'todo', title: 'B' })).state).toBe('proposed');
  });

  it('asks the application whether a file or someone named exists, once for each', async () => {
    const [ann, gone, photo] = [randomUUID(), randomUUID(), randomUUID()];
    const asked: string[] = [];
    const known = createBase({
      outside: (_tx, named) => {
        asked.push(...named.map((n) => `${n.kind}:${n.key}${n.pictures ? ':picture' : ''}`));
        return Promise.resolve(named.filter((n) => n.id === gone));
      },
    });
    const model = randomUUID();
    const write = (ops: OpInput[]) =>
      inSpace(db, space, (tx) => known.write(tx, manage, { actor: jean, via: 'app', ops }));
    await write([
      {
        kind: 'model.create',
        id: model,
        name: 'Post',
        fields: [
          { kind: 'text', key: 'title', label: 'Name' },
          { kind: 'who', key: 'who', label: 'Who', multiple: true },
          { kind: 'file', key: 'photo', label: 'Photo', pictures: true },
        ],
      },
    ]);
    const made = await write([
      { kind: 'record.create', model, values: { title: 'One', who: [ann], photo } },
    ]);
    expect(asked).toEqual(['who:who', 'file:photo:picture']);
    const record = made.effects[0]!.id;
    await expect(
      write([{ kind: 'record.update', record, values: { who: [ann, gone] } }]),
    ).rejects.toEqual(refused('who_unknown'));
    asked.length = 0;
    await write([{ kind: 'record.update', record, values: { title: 'Two' } }]);
    expect(asked).toEqual([]);
    const mine = (me: string) =>
      inSpace(db, space, (tx) =>
        known.count(tx, manage, {
          model,
          where: [{ field: 'who', is: 'any', value: ['me'] }],
          asker: { me },
        }),
      );
    expect([await mine(ann), await mine(gone)]).toEqual([1, 0]);
    // Without an application to ask, no one is known.
    await expect(
      say([{ kind: 'record.create', model, values: { title: 'Three', who: [ann] } }]),
    ).rejects.toEqual(refused('who_unknown'));
  });

  it('stays quick with twenty thousand records', async () => {
    await inSpace(db, space, async (tx) => {
      await tx.query(
        `insert into records (space_id, model_id, title, values)
         select kete_space(), $1, 'Person ' || n, jsonb_build_object('title', 'Person ' || n, 'age', n % 90)
         from generate_series(1, 20000) n`,
        [people.id],
      );
      const start = performance.now();
      const page = await base.list(tx, manage, {
        model: people.id,
        where: [{ field: 'age', is: 'over', value: 50 }],
        order: { by: 'age', down: true },
      });
      await base.search(tx, manage, 'person 19999');
      expect(page.records).toHaveLength(50);
      expect(performance.now() - start).toBeLessThan(2000);
      const counting = performance.now();
      await base.summary(tx, manage, {
        model: people.id,
        measure: { of: 'average', field: 'age' },
        parts: [{ by: 'tags' }],
      });
      expect(performance.now() - counting).toBeLessThan(2000);
    });
  });
});
