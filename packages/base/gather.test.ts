import { randomUUID } from 'node:crypto';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  runMigrations,
  type Scoped,
} from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Access, BASE_MIGRATIONS, type Change, createBase } from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const field = (kind: string, key: string, more = {}) => ({ kind, key, label: key, ...more });
const coded = (code: string, details?: object) =>
  expect.objectContaining({ code, ...(details && { details: expect.objectContaining(details) }) });
const euros = (n: number) => ({ amount: n.toFixed(2), currency: 'EUR' });

describe.skipIf(!url)('fields gathered from other records', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let bills: string;
  let paid: string;
  let people: string;
  let told: Change[];
  const base = createBase({
    onChange: async (_tx: Scoped, change: Change) => {
      told.push(change);
    },
  });
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const write = (ops: object[], more = {}) =>
    here((tx) =>
      base.write(tx, manage, {
        actor: { kind: 'person', id: 'jean' },
        via: 'app',
        ops,
        ...more,
      } as never),
    );
  const create = async (model: string, values: object) =>
    (await write([{ kind: 'record.create', model, values }])).effects[0]!.id;
  const set = (record: string, values: object) =>
    write([{ kind: 'record.update', record, values }]);
  const read = async (id: string) => (await here((tx) => base.get(tx, manage, id))).values;
  const gather = (...terms: object[]) => ({ calc: { gather: terms } });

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
    told = [];
    [bills, paid, people] = [randomUUID(), randomUUID(), randomUUID()];
    await write([
      {
        kind: 'model.create',
        id: people,
        name: 'People',
        fields: [
          field('text', 'title'),
          field('money', 'owes', gather({ model: bills, by: 'for', of: 'left' })),
          field(
            'number',
            'open',
            gather({ model: bills, by: 'for', where: [{ field: 'left', is: 'over', value: 0 }] }),
          ),
        ],
      },
      {
        kind: 'model.create',
        id: bills,
        name: 'Bills',
        fields: [
          field('text', 'title'),
          field('link', 'for', { model: people }),
          field('money', 'total'),
          field(
            'money',
            'paid',
            gather(
              {
                model: paid,
                by: 'bill',
                of: 'amount',
                where: [{ field: 'ok', is: 'equal', value: true }],
              },
              { way: 'less', model: paid, by: 'bill', of: 'back' },
            ),
          ),
          field('money', 'left', { calc: { do: 'subtract', of: ['total', 'paid'] } }),
          field('choice', 'state', { options: ['draft', 'sent'] }),
          field('text', 'note'),
        ],
        freeze: { field: 'state', at: ['sent'], open: [] },
      },
      {
        kind: 'model.create',
        id: paid,
        name: 'Payments',
        fields: [
          field('text', 'title'),
          field('link', 'bill', { model: bills }),
          field('money', 'amount'),
          field('money', 'back'),
          field('checkbox', 'ok', { start: { value: true } }),
        ],
      },
    ]);
  });

  it('1, 2 and 5. follows what is made, corrected, moved, deleted and undone, through three tables', async () => {
    const jo = await create(people, { title: 'Jo' });
    const [a, b] = [
      await create(bills, { title: 'A', for: jo, total: 100 }),
      await create(bills, { title: 'B', for: jo, total: 50 }),
    ];
    expect(await read(jo)).toMatchObject({ owes: euros(150), open: 2 });
    await set(a, { state: 'sent' });
    const { version } = await here((tx) => base.get(tx, manage, a));
    const p = await create(paid, { title: 'p', bill: a, amount: 60 });
    // The bill is settled, and is brought up to date all the same; whoever corrects it is not stopped.
    expect(await read(a)).toMatchObject({ paid: euros(60), left: euros(40) });
    expect((await here((tx) => base.get(tx, manage, a))).version).toBe(version);
    expect(await read(jo)).toMatchObject({ owes: euros(90) });
    // Whoever waits for a sum hears of it, with what it was.
    const heard = told.at(-1)!.effects.find((e) => e.id === a)!;
    expect(heard).toMatchObject({ before: { values: { left: euros(100) } } });
    expect(heard).toMatchObject({ after: { values: { left: euros(40) } } });
    const { changes } = await here((tx) => base.history(tx, manage, { record: a }));
    expect(changes).toHaveLength(2);

    await set(p, { amount: 70, back: 10 });
    expect(await read(a)).toMatchObject({ paid: euros(60) });
    await set(p, { ok: false });
    expect(await read(a)).toMatchObject({ paid: euros(-10) });
    const moved = await set(p, { ok: true, bill: b });
    expect(await read(a)).toMatchObject({ paid: euros(0), left: euros(100) });
    expect(await read(b)).toMatchObject({ paid: euros(60), left: euros(-10) });
    expect(await read(jo)).toMatchObject({ owes: euros(90), open: 1 });
    const undo = (id: string) =>
      here((tx) => base.undo(tx, manage, id, { kind: 'person', id: 'jean' }));
    await undo(moved.id);
    expect(await read(a)).toMatchObject({ paid: euros(-10) });
    await set(p, { ok: true });
    const gone = await write([{ kind: 'record.delete', record: p }]);
    expect(await read(a)).toMatchObject({ left: euros(100) });
    await undo(gone.id);
    expect(await read(a)).toMatchObject({ left: euros(40) });
    // Nobody writes it.
    await expect(set(a, { paid: 3 })).rejects.toEqual(coded('bad_values'));
  });

  it('5. a payment that came since does not stop another correction from being undone', async () => {
    const a = await create(bills, { title: 'A', total: 100 });
    const noted = await set(a, { note: 'call' });
    await create(paid, { title: 'p', bill: a, amount: 60 });
    await here((tx) => base.undo(tx, manage, noted.id, { kind: 'person', id: 'jean' }));
    expect(await read(a)).toMatchObject({ paid: euros(60), left: euros(40) });
    expect((await read(a))['note']).toBeUndefined();
    // What was proposed is accepted, whatever was paid since.
    const asked = await write(
      [
        {
          kind: 'record.create',
          id: randomUUID(),
          model: paid,
          values: { title: 'q', bill: a, amount: 5 },
        },
      ],
      { propose: true },
    );
    await create(paid, { title: 'r', bill: a, amount: 1 });
    await here((tx) =>
      base.decide(tx, manage, asked.id, { by: { kind: 'person', id: 'jean' }, accept: true }),
    );
    expect(await read(a)).toMatchObject({ left: euros(34) });
  });

  it('2. filters, sorts and sums up like any other', async () => {
    for (const [title, total] of [
      ['A', 10],
      ['B', 30],
      ['C', 20],
    ] as const)
      await create(paid, { title, amount: total, bill: await create(bills, { title, total: 30 }) });
    const { records } = await here((tx) =>
      base.list(tx, manage, {
        model: bills,
        where: [{ field: 'left', is: 'over', value: 0 }],
        order: { by: 'paid', down: true },
      }),
    );
    expect(records.map((r) => r.title)).toEqual(['C', 'A']);
    const { total } = await here((tx) =>
      base.summary(tx, manage, { model: bills, measure: { of: 'sum', field: 'left' } }),
    );
    expect(total.value).toBe('30.00');
  });

  it('3. ten payments at once are all counted', async () => {
    const a = await create(bills, { title: 'A', total: 100 });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => create(paid, { title: `${i}`, bill: a, amount: 3.33 })),
    );
    expect(await read(a)).toMatchObject({ paid: euros(33.3), left: euros(66.7) });
  });

  it('1. reads a link and a number held in lines', async () => {
    const [things, orders] = [randomUUID(), randomUUID()];
    await write([
      {
        kind: 'model.create',
        id: things,
        name: 'Things',
        fields: [
          field('text', 'title'),
          field(
            'number',
            'held',
            gather({
              model: orders,
              lines: 'lines',
              by: 'thing',
              of: 'count',
              where: [{ field: 'state', is: 'not', value: 'done' }],
            }),
          ),
        ],
      },
      {
        kind: 'model.create',
        id: orders,
        name: 'Orders',
        fields: [
          field('text', 'title'),
          field('choice', 'state', { options: ['open', 'done'] }),
          field('lines', 'lines', {
            columns: [field('link', 'thing', { model: things }), field('number', 'count')],
          }),
        ],
      },
    ]);
    const [x, y] = [await create(things, { title: 'X' }), await create(things, { title: 'Y' })];
    const lines = [
      { thing: x, count: 2 },
      { thing: y, count: 1 },
      { thing: x, count: 3.5 },
    ];
    const o = await create(orders, { title: 'O', lines });
    expect([(await read(x))['held'], (await read(y))['held']]).toEqual([5.5, 1]);
    await set(o, { lines: lines.slice(1) });
    expect((await read(x))['held']).toBe(3.5);
    await set(o, { state: 'done' });
    expect([(await read(x))['held'], (await read(y))['held']]).toEqual([0, 0]);
  });

  it('4. is right at once on a table already full; what cannot be added up is refused and named', async () => {
    const jo = await create(people, { title: 'Jo' });
    await create(bills, { title: 'A', for: jo, total: 100 });
    const model = async (id: string) =>
      (await here((tx) => base.models(tx, manage))).find((m) => m.id === id)!;
    const add = async (id: string, ...more: object[]) =>
      write([{ kind: 'model.update', model: id, fields: [...(await model(id)).fields, ...more] }]);
    await add(people, field('money', 'asked', gather({ model: bills, by: 'for', of: 'total' })));
    expect(await read(jo)).toMatchObject({ asked: euros(100) });

    const refused = (id: string, ...terms: object[]) =>
      expect(add(id, field('money', 'bad', gather(...terms)))).rejects.toEqual(
        coded('gather_wrong', { field: 'bad' }),
      );
    await refused(people, { model: bills, by: 'title', of: 'total' });
    await refused(people, { model: paid, by: 'bill', of: 'amount' });
    await refused(people, { model: bills, by: 'for' });
    await refused(people, { model: randomUUID(), by: 'for', of: 'total' });
    // Another currency.
    await add(bills, field('money', 'dollars', { currency: 'USD' }));
    await refused(people, { model: bills, by: 'for', of: 'dollars' });
    // A circle, through another table.
    await add(paid, field('link', 'who', { model: people }));
    await add(bills, field('link', 'by', { model: people }));
    await expect(
      add(
        people,
        field('link', 'bill', { model: bills }),
        field('money', 'ring', gather({ model: bills, by: 'by', of: 'round' })),
      ),
    ).rejects.toEqual(coded('gather_wrong'));
    await add(
      people,
      field('link', 'bill', { model: bills }),
      field('money', 'ring', gather({ model: bills, by: 'by', of: 'total' })),
    );
    await add(bills, field('money', 'round', gather({ model: people, by: 'bill', of: 'ring' })));
    const looped = (await model(people)).fields.map((f) =>
      f.key === 'ring' ? { ...f, ...gather({ model: bills, by: 'by', of: 'round' }) } : f,
    );
    await expect(write([{ kind: 'model.update', model: people, fields: looped }])).rejects.toEqual(
      coded('gather_wrong', { field: 'ring' }),
    );
    // What is added up elsewhere does not go away alone.
    await expect(write([{ kind: 'model.delete', model: paid }])).rejects.toEqual(
      coded('model_linked'),
    );
  });

  it('6. parts of an amount fall right to the last cent', async () => {
    const quotes = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: quotes,
        name: 'Quotes',
        fields: [
          field('text', 'title'),
          field('money', 'net'),
          field('money', 'tax', { calc: { do: 'multiply', of: ['net', 0.2] } }),
          field('lines', 'parts', {
            columns: [
              field('text', 'what'),
              field('number', 'part'),
              field('money', 'net', { calc: { share: 'net', by: 'part' }, total: true }),
              field('money', 'tax', { calc: { share: 'tax', by: 'part' } }),
              field('money', 'all', { calc: { do: 'add', of: ['net', 'tax'] } }),
            ],
          }),
          field('money', 'asked', { calc: { sum: 'parts', of: 'all' } }),
        ],
      },
    ]);
    const parts = [33.333333, 33.333333, 33.333334].map((part) => ({ what: 'x', part }));
    const q = await create(quotes, { title: 'Q', net: 100, parts });
    const cents = async (key: string) =>
      ((await read(q))['parts'] as Record<string, { amount: string }>[]).map((l) => l[key]!.amount);
    expect(await cents('net')).toEqual(['33.33', '33.34', '33.33']);
    expect((await read(q))['asked']).toEqual(euros(120));
    await set(q, { net: 0.05 });
    expect(await cents('net')).toEqual(['0.02', '0.01', '0.02']);
    await set(q, {
      net: 100,
      parts: [
        { what: 'first', part: 30 },
        { what: 'rest', part: 70 },
      ],
    });
    expect(await cents('all')).toEqual(['36.00', '84.00']);
    // Sent back as they were read, with what is worked out from the shares.
    await set(q, { parts: (await read(q))['parts'] });
    expect(await cents('all')).toEqual(['36.00', '84.00']);
    await set(q, { parts: [33.33, 33.33, 33.34].map((part) => ({ what: 'x', part })) });
    expect(await cents('net')).toEqual(['33.33', '33.33', '33.34']);
  });

  it('7. what is said takes the place of a calculation, and gives it back', async () => {
    const model = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: model,
        name: 'Works',
        fields: [
          field('text', 'title'),
          field('number', 'hours'),
          field('number', 'agreed'),
          field('number', 'total', {
            calc: { do: 'multiply', of: ['hours', 2] },
            instead: 'agreed',
          }),
        ],
      },
    ]);
    const w = await create(model, { title: 'W', hours: 4 });
    expect((await read(w))['total']).toBe(8);
    await set(w, { agreed: 7 });
    expect((await read(w))['total']).toBe(7);
    await set(w, { agreed: null });
    expect((await read(w))['total']).toBe(8);
  });

  it('8. a number is given when it is shown, and two at once follow each other', async () => {
    const model = randomUUID();
    await write([
      {
        kind: 'model.create',
        id: model,
        name: 'Papers',
        fields: [
          field('text', 'title'),
          field('choice', 'state', { options: ['draft', 'sent'] }),
          field('serial', 'no', {
            prefix: 'F',
            show: [{ field: 'state', is: 'equal', value: 'sent' }],
          }),
        ],
        freeze: { field: 'state', at: ['sent'], open: [] },
      },
    ]);
    const ids = await Promise.all(
      ['a', 'b', 'c'].map((title) => create(model, { title, state: 'draft' })),
    );
    expect((await read(ids[0]!))['no']).toBeUndefined();
    await write([{ kind: 'record.delete', record: ids[0]! }]);
    await Promise.all(ids.slice(1).map((id) => set(id, { state: 'sent' })));
    const all = await Promise.all(ids.slice(1).map(read));
    expect(all.map((v) => v['no']).sort()).toEqual(['F-0001', 'F-0002']);
  });
});
