import { randomUUID } from 'node:crypto';
import { CORE_MIGRATIONS, createDatabase, type Database, inSpace, runMigrations } from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Access,
  asJsonSchema,
  BASE_MIGRATIONS,
  type Change,
  createBase,
  type FieldInput,
  isShown,
  ModelFields,
  type OpInput,
  placeBlock,
  READY_BLOCKS,
  type Rule,
  toCsv,
  type WriteRequest,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const jean = { kind: 'person', id: 'jean' } as const;
const lea = { kind: 'person', id: randomUUID() } as const;
const nora = { kind: 'agent', id: 'nora' } as const;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const title = { kind: 'text', key: 'title', label: 'Name' } as const;

describe.skipIf(!url)('rich records', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let day = '2026-05-04';
  const base = createBase({
    day: async () => day,
    // Lea is someone here; no one else is known outside.
    outside: async (_, named) => named.filter((n) => n.id !== lea.id),
  });
  const inside = <T>(job: Parameters<typeof inSpace<T>>[2]) => inSpace(db, space, job);
  const say = (ops: OpInput[], more: Partial<WriteRequest> = {}, access = manage) =>
    inside((tx) => base.write(tx, access, { actor: jean, via: 'test', ops, ...more }));
  const values = async (id: string) => (await inside((tx) => base.get(tx, manage, id))).values;
  const idOf = (c: Change, i = 0) => c.effects[i]!.id;
  const add = async (model: string, given: Record<string, unknown>, more = {}, access = manage) =>
    idOf(await say([{ kind: 'record.create', model, values: given }], more, access));
  const change = (record: string, given: Record<string, unknown>, more = {}, access = manage) =>
    say([{ kind: 'record.update', record, values: given }], more, access);

  let [customers, articles, quotes] = ['', '', ''];
  let quoteFields: FieldInput[] = [];
  const fieldsOfQuote = (): FieldInput[] => [
    { ...title, start: { by: 'customer', read: 'title' } },
    { kind: 'serial', key: 'number', label: 'Number', prefix: 'DEV', yearly: true },
    { kind: 'link', key: 'customer', label: 'Customer', model: customers },
    { kind: 'text', key: 'address', label: 'Address', start: { by: 'customer', read: 'address' } },
    { kind: 'date', key: 'made', label: 'Made', start: { now: true } },
    { kind: 'who', key: 'by', label: 'By', start: { now: true } },
    {
      kind: 'lines',
      key: 'lines',
      label: 'Lines',
      columns: [
        { kind: 'link', key: 'article', label: 'Article', model: articles },
        { kind: 'number', key: 'quantity', label: 'Quantity', required: true },
        { kind: 'money', key: 'price', label: 'Price', start: { by: 'article', read: 'price' } },
        {
          kind: 'money',
          key: 'amount',
          label: 'Amount',
          calc: { do: 'multiply', of: ['quantity', 'price'] },
        },
      ],
    },
    { kind: 'money', key: 'net', label: 'Net', calc: { sum: 'lines', of: 'amount' } },
    { kind: 'money', key: 'tax', label: 'Tax', calc: { do: 'multiply', of: ['net', 0.2] } },
    { kind: 'money', key: 'total', label: 'Total', calc: { do: 'add', of: ['net', 'tax'] } },
    { kind: 'money', key: 'paid', label: 'Paid' },
    { kind: 'money', key: 'left', label: 'Left', calc: { do: 'subtract', of: ['total', 'paid'] } },
    {
      kind: 'choice',
      key: 'step',
      label: 'Step',
      options: ['Draft', 'Accepted', 'Billed'],
      step: true,
      start: { value: 'Draft' },
    },
  ];
  const freeze = { field: 'step', at: ['Accepted', 'Billed'], open: ['paid'] };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS]);
  });
  afterAll(async () => {
    await db.end();
    await test.drop();
  });
  beforeEach(async () => {
    space = randomUUID();
    day = '2026-05-04';
    [customers, articles, quotes] = [randomUUID(), randomUUID(), randomUUID()];
    quoteFields = fieldsOfQuote();
    await say([
      {
        kind: 'model.create',
        id: customers,
        name: 'Customers',
        fields: [title, { kind: 'text', key: 'address', label: 'Address' }],
      },
      {
        kind: 'model.create',
        id: articles,
        name: 'Articles',
        fields: [title, { kind: 'money', key: 'price', label: 'Price' }],
      },
      { kind: 'model.create', id: quotes, name: 'Quotes', fields: quoteFields, freeze },
    ]);
  });

  it('works out lines and totals to the cent, and lets nobody write them', async () => {
    const id = await add(quotes, {
      title: 'Q',
      paid: '10',
      lines: [
        { quantity: 3, price: '19.99' },
        { quantity: 0.1, price: '0.70' },
        { quantity: 1, price: '100' },
        {},
      ],
    });
    const kept = await values(id);
    expect((kept['lines'] as { amount: unknown }[]).map((l) => l.amount)).toEqual([
      eur('59.97'),
      eur('0.07'),
      eur('100.00'),
    ]);
    expect(kept).toMatchObject({
      net: eur('160.04'),
      tax: eur('32.01'),
      total: eur('192.05'),
      left: eur('182.05'),
    });
    await expect(change(id, { total: '5' })).rejects.toMatchObject({
      code: 'bad_values',
      details: { problems: [{ key: 'total', expected: expect.stringContaining('by itself') }] },
    });
    await expect(
      change(id, { lines: [{ quantity: 1, price: '2', amount: '3' }] }),
    ).rejects.toMatchObject({ code: 'bad_values' });
    // Read and sent back whole, nothing is refused and nothing moves.
    expect((await change(id, kept)).effects).toEqual([]);
    await change(id, { lines: [] });
    expect(await values(id)).not.toHaveProperty('total');
  });

  it('says where a line is wrong', async () => {
    for (const [line, said] of [
      [{ quantity: 'two' }, /line 1, quantity: number/],
      [{ price: '3' }, /line 1, quantity/],
      [{ quantity: 1, size: 3 }, /no column "size"/],
      [{ quantity: 1, price: { amount: '3', currency: 'USD' } }, /in EUR/],
    ] as const)
      await expect(add(quotes, { title: 'Q', lines: [line] })).rejects.toMatchObject({
        details: { problems: [{ key: 'lines', expected: expect.stringMatching(said) }] },
      });
    await expect(
      add(quotes, { title: 'Q', lines: [{ quantity: 1, article: randomUUID() }] }),
    ).rejects.toMatchObject({ code: 'link_unknown' });
  });

  it('numbers without twin nor hole, and again from one each year', async () => {
    const made = await Promise.all(Array.from({ length: 6 }, () => add(quotes, { title: 'Q' })));
    const numbers = await Promise.all(made.map(async (id) => (await values(id))['number']));
    expect([...numbers].sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `DEV-2026-000${n}`));
    const asked = await say([{ kind: 'record.create', model: quotes, values: { title: 'P' } }], {
      propose: true,
    });
    const after = (c: Change) => (c.effects[0] as { after: { values: object } }).after.values;
    expect(after(asked)).not.toHaveProperty('number');
    const other = await say([{ kind: 'record.create', model: quotes, values: { title: 'R' } }], {
      propose: true,
    });
    const decide = (id: string, accept: boolean) =>
      inside((tx) => base.decide(tx, manage, id, { by: jean, accept }));
    await decide(asked.id, false);
    expect(after(await decide(other.id, true))).toMatchObject({ number: 'DEV-2026-0007' });
    day = '2027-01-02';
    expect((await values(await add(quotes, { title: 'Q' })))['number']).toBe('DEV-2027-0001');
    await expect(add(quotes, { title: 'Q', number: 'X' })).rejects.toMatchObject({
      code: 'bad_values',
    });
  });

  it('starts from what is known, and follows a new choice unless someone wrote', async () => {
    const aubry = await add(customers, { title: 'Aubry', address: 'Lyon' });
    const roux = await add(customers, { title: 'Roux', address: 'Nice' });
    const chair = await add(articles, { title: 'Chair', price: '40' });
    const id = await add(quotes, { customer: aubry, lines: [{ article: chair, quantity: 2 }] });
    expect(await values(id)).toMatchObject({
      title: 'Aubry',
      address: 'Lyon',
      made: '2026-05-04',
      step: 'Draft',
      net: eur('80.00'),
    });
    const entry = await inside((tx) => base.get(tx, manage, id));
    expect(entry.sources).not.toHaveProperty('address');
    await change(aubry, { address: 'Paris' });
    await change(id, { paid: '1' });
    expect((await values(id))['address']).toBe('Lyon');
    await change(id, { customer: roux });
    expect((await values(id))['address']).toBe('Nice');
    await change(id, { address: 'By hand' });
    await change(id, { customer: aubry });
    expect((await values(id))['address']).toBe('By hand');
    // Left empty on purpose: it stays so.
    const bare = await add(quotes, { title: 'Q', customer: aubry, address: null });
    expect(await values(bare)).not.toHaveProperty('address');
  });

  it('tells all that hangs on a record, however far', async () => {
    const orders = randomUUID();
    await say([
      {
        kind: 'model.create',
        id: orders,
        name: 'Orders',
        fields: [title, { kind: 'link', key: 'quote', label: 'Quote', model: quotes }],
      },
    ]);
    const [aubry, roux] = [
      await add(customers, { title: 'A' }),
      await add(customers, { title: 'R' }),
    ];
    const chair = await add(articles, { title: 'Chair', price: '40' });
    const lines = [{ article: chair, quantity: 1 }];
    const quote = await add(quotes, { customer: aubry });
    const order = await add(orders, { title: 'O', quote });
    const other = await add(quotes, { customer: roux, lines });
    const on = async (...ids: string[]) => (await inside((tx) => base.hanging(tx, ids))).sort();
    expect(await on(aubry)).toEqual([aubry, quote, order].sort());
    expect(await on(chair, order)).toEqual([chair, order, other].sort());
    await say([{ kind: 'record.delete', record: quote }]);
    expect(await on(aubry)).toEqual([aubry]);
  });

  it('begins with lines when there are some, and with what one wrote otherwise', async () => {
    const plans = randomUUID();
    const parts = (start: object[]) => ({
      kind: 'lines' as const,
      key: 'parts',
      label: 'Parts',
      columns: [
        { kind: 'text' as const, key: 'label', label: 'Part' },
        { kind: 'number' as const, key: 'percent', label: 'Per cent' },
      ],
      start: { value: start },
    });
    const first = { label: 'First', percent: 30 };
    const model = (start: object[]) =>
      ({
        kind: 'model.create',
        id: plans,
        name: 'Plans',
        fields: [title, parts(start)],
      }) as OpInput;
    await expect(say([model([{ nowhere: 1 }])])).rejects.toMatchObject({ code: 'start_wrong' });
    await say([model([first, { label: 'Rest', percent: 70 }])]);
    const id = await add(plans, { title: 'P' });
    expect((await values(id))['parts']).toMatchObject([first, { label: 'Rest', percent: 70 }]);
    const own = await add(plans, { title: 'P', parts: [{ label: 'All', percent: 100 }] });
    expect((await values(own))['parts']).toHaveLength(1);
    expect(await values(await add(plans, { title: 'P', parts: null }))).not.toHaveProperty('parts');
  });

  it('gives tomorrow what was shown today', async () => {
    const aubry = await add(customers, { title: 'Aubry', address: 'Lyon' });
    const asked = await say(
      [{ kind: 'record.create', model: quotes, values: { customer: aubry } }],
      { actor: nora, propose: true },
    );
    day = '2026-05-05';
    await change(aubry, { address: 'Paris' });
    const done = await inside((tx) =>
      base.decide(tx, manage, asked.id, { by: jean, accept: true }),
    );
    expect(await values(idOf(done))).toMatchObject({ address: 'Lyon', made: '2026-05-04' });
    // Nobody outside says what came by itself.
    const forged = { kind: 'record.create', model: quotes, values: { title: 'Q' } } as OpInput;
    const id = idOf(await say([{ ...forged, starts: { address: 'Forged' } } as OpInput]));
    expect(await values(id)).not.toHaveProperty('address');
  });

  it('settles a record for everyone, but for its step and what stays open', async () => {
    const id = await add(quotes, { title: 'Q', lines: [{ quantity: 1, price: '100' }] });
    await change(id, { step: 'Accepted' }, { actor: nora });
    for (const actor of [jean, nora]) {
      await expect(change(id, { title: 'Other' }, { actor })).rejects.toMatchObject({
        code: 'record_frozen',
        details: { field: 'Step', step: 'Accepted' },
      });
      await expect(say([{ kind: 'record.delete', record: id }], { actor })).rejects.toMatchObject({
        code: 'record_frozen',
      });
    }
    // The formula changes: what was agreed does not.
    const fields = quoteFields.map((f) =>
      f.key === 'tax' ? { ...f, calc: { do: 'multiply' as const, of: ['net', 0.5] } } : f,
    ) as FieldInput[];
    await say([{ kind: 'model.update', model: quotes, fields }]);
    await change(id, { paid: '20', step: 'Billed' });
    expect(await values(id)).toMatchObject({ total: eur('120.00'), left: eur('100.00') });
    const asked = await change(id, { step: 'Draft' }, { actor: nora });
    expect(asked.state).toBe('proposed');
    // Several steps in one go do not go around it.
    const sly = await say(
      [
        { kind: 'record.update', record: id, values: { step: 'Draft' } },
        { kind: 'record.update', record: id, values: { title: 'Sly' } },
        { kind: 'record.update', record: id, values: { step: 'Billed' } },
      ],
      { actor: nora },
    );
    expect(sly.state).toBe('proposed');
    await change(id, { step: 'Draft' });
    await change(id, { title: 'Other' });
    expect(await values(id)).toMatchObject({ title: 'Other', total: eur('150.00') });
  });

  it('asks a field only when an answer calls for it', async () => {
    const model = randomUUID();
    await say([
      {
        kind: 'model.create',
        id: model,
        name: 'Contacts',
        fields: [
          title,
          { kind: 'choice', key: 'type', label: 'Type', options: ['Person', 'Company'] },
          {
            kind: 'text',
            key: 'legal',
            label: 'Legal name',
            required: true,
            show: [{ field: 'type', is: 'equal', value: 'Company' }],
          },
        ],
      },
    ]);
    const id = await add(model, { title: 'A', type: 'Person' });
    await expect(change(id, { type: 'Company' })).rejects.toMatchObject({
      details: { problems: [{ code: 'required', key: 'legal' }] },
    });
    await change(id, { type: 'Company', legal: 'A Ltd' });
    await change(id, { type: 'Person' });
    expect(await values(id)).toMatchObject({ legal: 'A Ltd' });
  });

  it('shows what leads to a record, by a field and by a line', async () => {
    const aubry = await add(customers, { title: 'Aubry' });
    const chair = await add(articles, { title: 'Chair', price: '40' });
    const id = await add(quotes, { customer: aubry, lines: [{ article: chair, quantity: 1 }] });
    const of = (id: string, access = manage) => inside((tx) => base.linked(tx, access, id));
    expect(await of(aubry)).toEqual([
      {
        model: quotes,
        key: 'customer',
        count: 1,
        records: [{ id, title: 'Aubry', number: expect.any(String) }],
      },
    ]);
    // The number is as closed as its field.
    const blind = { level: 'read' as const, models: { [quotes]: { hidden: ['number'] } } };
    expect((await of(aubry, blind))[0]!.records).toEqual([{ id, title: 'Aubry' }]);
    expect(await of(chair)).toMatchObject([{ key: 'lines', column: 'article', count: 1 }]);
    expect(await of(aubry, { level: 'read', models: { [quotes]: { see: false } } })).toEqual([]);
    expect(
      await of(aubry, { level: 'read', models: { [quotes]: { hidden: ['customer'] } } }),
    ).toEqual([]);
    await expect(say([{ kind: 'model.delete', model: articles }])).rejects.toMatchObject({
      code: 'model_in_use',
    });
  });

  it('tells nothing of a hidden field, and keeps it when someone blind to it edits', async () => {
    const blind: Access = {
      level: 'manage',
      models: { [quotes]: { hidden: ['customer', 'net', 'step', 'paid'] } },
    };
    const seen = (await inside((tx) => base.models(tx, blind))).find((m) => m.id === quotes)!;
    expect(JSON.stringify(seen)).not.toMatch(/customer|"net"|"step"|paid|Accepted/);
    expect(JSON.stringify(asJsonSchema(seen.fields))).not.toMatch(/customer|Accepted/i);
    await say(
      [
        {
          kind: 'model.update',
          model: quotes,
          fields: ModelFields.parse(seen.fields),
          freeze: null,
          name: 'Offers',
        },
      ],
      {},
      blind,
    );
    const whole = (await inside((tx) => base.models(tx, manage))).find((m) => m.id === quotes)!;
    expect(whole.freeze).toEqual(freeze);
    expect(whole.fields.find((f) => f.key === 'address')).toMatchObject({
      start: { by: 'customer', read: 'address' },
    });
    expect(whole.fields.find((f) => f.key === 'tax')).toMatchObject({ calc: { of: ['net', 0.2] } });
    const id = await add(quotes, { title: 'Q', step: 'Accepted' });
    await expect(change(id, { title: 'X' }, {}, blind)).rejects.toMatchObject({
      code: 'record_frozen',
      details: {},
    });
    // What cannot be read elsewhere is not taken from there.
    const secret = await add(customers, { title: 'Aubry', address: 'Secret' });
    const half: Access = { level: 'write', models: { [customers]: { hidden: ['address'] } } };
    expect(await values(await add(quotes, { customer: secret }, {}, half))).not.toHaveProperty(
      'address',
    );
  });

  it('refuses fields that lean on nothing', async () => {
    const wrong = (extra: FieldInput[], more = {}) =>
      say([{ kind: 'model.create', name: randomUUID(), fields: [title, ...extra], ...more }]);
    const n = (key: string, of: string[]): FieldInput => ({
      kind: 'number',
      key,
      label: key,
      calc: { do: 'add', of },
    });
    await expect(wrong([n('a', ['b']), n('b', ['a'])])).rejects.toMatchObject({
      code: 'calc_wrong',
    });
    await expect(wrong([n('a', ['title'])])).rejects.toMatchObject({ code: 'calc_wrong' });
    await expect(
      wrong([{ kind: 'text', key: 'a', label: 'A', show: [{ field: 'b', is: 'filled' }] }]),
    ).rejects.toMatchObject({ code: 'show_wrong' });
    await expect(
      wrong([
        { kind: 'link', key: 'c', label: 'C', model: customers },
        { kind: 'text', key: 'a', label: 'A', start: { by: 'c', read: 'nothing' } },
      ]),
    ).rejects.toMatchObject({ code: 'start_wrong', details: { key: 'a' } });
    await expect(wrong([], { freeze })).rejects.toMatchObject({ code: 'freeze_wrong' });
  });

  it('places each ready block, twice, in an empty model and in a full one', async () => {
    for (const lang of ['fr', 'en'] as const)
      for (const start of [[title], quoteFields]) {
        let fields = [...start] as FieldInput[];
        let rules: Rule[] = [];
        for (const block of [...READY_BLOCKS(lang), ...READY_BLOCKS(lang)]) {
          const placed = placeBlock(fields, block);
          fields = [...fields, ...placed.fields];
          rules = [...rules, ...placed.rules];
        }
        const made = await say([
          { kind: 'model.create', name: `${lang} ${start.length}`, fields, rules },
        ]);
        expect(made.state).toBe('applied');
      }
    const blocks = READY_BLOCKS('en');
    const [lines, payment] = ['lines', 'payment'].map((id) => blocks.find((b) => b.id === id)!);
    let fields = [title] as FieldInput[];
    for (const b of [lines!, payment!])
      fields = [...fields, ...placeBlock(fields, b, { currency: 'XOF' }).fields];
    // The total already there is what is to pay.
    expect(fields.some((f) => f.key === 'to_pay')).toBe(false);
    const model = idOf(await say([{ kind: 'model.create', name: 'Bills', fields }]));
    const id = await add(model, {
      title: 'B',
      lines: [{ item: 'A', quantity: 2, price: '500' }],
      tax_rate: 18,
      paid: '180',
    });
    expect(await values(id)).toMatchObject({
      total: { amount: '1180.00', currency: 'XOF' },
      left: { amount: '1000.00', currency: 'XOF' },
    });
  });

  it('keeps a section of a model as a block that stands by itself', async () => {
    const kept = await inside((tx) =>
      base.keepBlock(tx, manage, {
        name: 'Delivery',
        fields: [
          {
            kind: 'text',
            key: 'place',
            label: 'Place',
            start: { by: 'customer', read: 'address' },
          },
          { kind: 'number', key: 'boxes', label: 'Boxes' },
          {
            kind: 'number',
            key: 'feet',
            label: 'Feet',
            calc: { do: 'multiply', of: ['boxes', 4] },
          },
          {
            kind: 'money',
            key: 'half',
            label: 'Half',
            calc: { do: 'multiply', of: ['total', 0.5] },
          },
        ],
        rules: [{ key: 'r', name: 'Some', hold: [{ field: 'elsewhere', is: 'filled' }] }],
      }),
    );
    expect(kept.rules).toEqual([]);
    expect(kept.fields.map((f) => 'calc' in f || 'start' in f)).toEqual([
      false,
      false,
      true,
      false,
    ]);
    const keep = (access: Access, name: string) =>
      inside((tx) => base.keepBlock(tx, access, { name, fields: kept.fields as FieldInput[] }));
    await expect(keep({ level: 'write' }, 'Other')).rejects.toMatchObject({ code: 'not_allowed' });
    await expect(keep(manage, 'delivery')).rejects.toMatchObject({ code: 'name_taken' });
    expect(await inside((tx) => base.blocks(tx))).toHaveLength(1);
    await inside((tx) => base.dropBlock(tx, manage, kept.id));
    expect(await inside((tx) => base.blocks(tx))).toEqual([]);
  });

  it('undoes exactly, finds words of a line, writes lines in a spreadsheet', async () => {
    const chair = await add(articles, { title: 'Chair', price: '40' });
    const done = await say([
      {
        kind: 'record.create',
        model: quotes,
        values: { title: 'Q', lines: [{ article: chair, quantity: 2 }] },
      },
    ]);
    const list = await inside((tx) => base.list(tx, manage, { model: quotes }));
    const model = (await inside((tx) => base.models(tx, manage))).find((m) => m.id === quotes)!;
    expect(toCsv(model.fields, list.records, new Map([[chair, 'Chair']]))).toContain(
      'Chair | 2 | 40.00 | 80.00',
    );
    // The name of a column is not a word of the record.
    expect(await inside((tx) => base.search(tx, manage, 'quantity'))).toEqual([]);
    await inside((tx) => base.undo(tx, manage, done.id, jean));
    await expect(values(idOf(done))).rejects.toMatchObject({ code: 'record_unknown' });
  });

  it('a day and a name with a condition are taken the moment they show, once', async () => {
    const by = { actor: lea };
    const step = { kind: 'choice', key: 'step', label: 'Step', options: ['Draft', 'Sent', 'Off'] };
    const show = [{ field: 'step', is: 'equal', value: 'Sent' }];
    const fields = [
      title,
      { ...step, start: { value: 'Draft' } },
      { kind: 'date', key: 'left', label: 'Left', required: true, show, start: { now: true } },
      { kind: 'who', key: 'by', label: 'By', show, start: { now: true } },
      { kind: 'serial', key: 'number', label: 'Number', prefix: 'N', show },
    ] as FieldInput[];
    const model = idOf(await say([{ kind: 'model.create', name: 'Letters', fields }]));
    day = '2026-05-04';
    const one = await add(model, { title: 'One' });
    expect(await values(one)).toEqual({ title: 'One', step: 'Draft' });
    day = '2026-06-10';
    await change(one, { step: 'Sent' }, by);
    const there = { left: '2026-06-10', by: lea.id, number: 'N-0001' };
    expect(await values(one)).toMatchObject(there);
    // Never again, and it stays when what showed it is over.
    day = '2026-07-01';
    await change(one, { step: 'Off' });
    expect(await values(one)).toMatchObject(there);
    expect(isShown(ModelFields.parse(fields)[2]!, await values(one))).toBe(true);
    await change(one, { step: 'Sent' });
    expect(await values(one)).toMatchObject(there);
    // Someone's own word comes first; what is made already shown has it at once.
    const two = await add(model, { title: 'Two' });
    await change(two, { step: 'Sent', left: '2026-06-30' });
    expect((await values(two)).left).toBe('2026-06-30');
    expect(await values(await add(model, { title: 'Three', step: 'Sent' }, by))).toMatchObject({
      left: '2026-07-01',
      by: lea.id,
    });
    // Undone, it never left.
    const four = await add(model, { title: 'Four' });
    const gone = await change(four, { step: 'Sent' });
    await inside((tx) => base.undo(tx, manage, gone.id, jean));
    expect((await values(four)).left).toBeUndefined();
  });
});
