import { randomUUID } from 'node:crypto';
import { createDatabase, CORE_MIGRATIONS, type Database, inSpace, runMigrations } from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Access,
  BASE_MIGRATIONS,
  createBase,
  type FieldInput,
  type OpInput,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const jean = { kind: 'person', id: 'jean' } as const;
const nora = { kind: 'agent', id: 'nora' } as const;

const title = { kind: 'text', key: 'title', label: 'Name' } as const;
const email = {
  kind: 'text',
  key: 'email',
  label: 'E-mail',
  format: 'email',
  unique: true,
} as const;
const FIELDS: FieldInput[] = [
  title,
  email,
  { kind: 'text', key: 'phone', label: 'Phone', format: 'phone', unique: true },
  { kind: 'number', key: 'rank', label: 'Rank', unique: true },
  { kind: 'choice', key: 'state', label: 'State', options: ['Draft', 'Agreed'], step: true },
  { kind: 'money', key: 'price', label: 'Price' },
  { kind: 'date', key: 'start', label: 'Start' },
  { kind: 'date', key: 'end', label: 'End', time: true },
];
const agreed = {
  key: 'agreed',
  name: 'An agreed quote has a price.',
  when: [{ field: 'state', is: 'any', value: ['Agreed'] }],
  hold: [
    { field: 'price', is: 'filled' },
    { field: 'price', is: 'over', value: 0 },
  ],
} as const;
const order = {
  key: 'order',
  name: 'It ends after it starts.',
  when: [],
  hold: [{ field: 'end', is: 'from', than: 'start' }],
} as const;
const RULES = [agreed, order] as never;

describe.skipIf(!url)('rules', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let model: string;
  const base = createBase();
  const say = (ops: OpInput[], access = manage, actor: typeof jean | typeof nora = jean) =>
    inSpace(db, space, (tx) => base.write(tx, access, { actor, via: 'app', ops }));
  const code = (code: string, details?: object) =>
    expect.objectContaining({
      code,
      ...(details && { details: expect.objectContaining(details) }),
    });
  const add = async (values: Record<string, unknown>, access = manage) => {
    const id = randomUUID();
    await say([{ kind: 'record.create', id, model, values }], access);
    return id;
  };
  const set = (record: string, values: Record<string, unknown>, access = manage) =>
    say([{ kind: 'record.update', record, values }], access);
  const shape = (fields: FieldInput[], rules: unknown[] = []) =>
    say([{ kind: 'model.update', model, fields: fields as never, rules: rules as never }]);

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
    model = randomUUID();
    await say([
      { kind: 'model.create', id: model, name: 'Quote', fields: FIELDS as never, rules: RULES },
    ]);
  });

  it('gives a value to one record only, however it is typed', async () => {
    const one = await add({
      title: 'One',
      email: 'Lea@Example.org',
      phone: '+33 6 12 34',
      rank: 1,
    });
    for (const values of [{ email: 'lea@example.org' }, { phone: '+33-612.34' }, { rank: 1.0 }])
      await expect(add({ title: 'Two', ...values })).rejects.toEqual(
        code('not_unique', { records: [{ id: one, title: 'One' }] }),
      );
    // Its own value is no other's, and an empty one is no one's.
    await set(one, { email: 'LEA@example.org', title: 'Uno' });
    await add({ title: 'Three' });
    const four = await add({ title: 'Four', rank: 4 });
    await expect(set(four, { rank: 1 })).rejects.toEqual(code('not_unique'));
    // Two values exchanged in one change are never held twice.
    await say([
      { kind: 'record.update', record: one, values: { rank: 4 } },
      { kind: 'record.update', record: four, values: { rank: 1 } },
    ]);
  });

  it('settles two writings made at once', async () => {
    const all = await Promise.allSettled(
      Array.from({ length: 12 }, (_, n) => add({ title: `N${n}`, email: 'same@example.org' })),
    );
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of all) if (r.status === 'rejected') expect(r.reason).toEqual(code('not_unique'));
  });

  it('frees the value of a removed record, and does not bring back a double', async () => {
    const one = await add({ title: 'One', email: 'a@example.org' });
    const gone = await say([{ kind: 'record.delete', record: one }]);
    const two = await add({ title: 'Two', email: 'a@example.org' });
    const undo = () => inSpace(db, space, (tx) => base.undo(tx, manage, gone.id, jean));
    await expect(undo()).rejects.toEqual(code('not_unique'));
    await set(two, { email: 'b@example.org' });
    await undo();
    await expect(add({ title: 'Three', email: 'a@example.org' })).rejects.toEqual(
      code('not_unique'),
    );
  });

  it('refuses to make unique what already is not, and says which', async () => {
    const plain = FIELDS.map((f) => (f.key === 'email' ? { ...email, unique: false } : f));
    await shape(plain);
    await add({ title: 'One', email: 'a@example.org' });
    const two = await add({ title: 'Two', email: 'a@example.org' });
    const said = await inSpace(db, space, (tx) =>
      base.tryRules(tx, manage, model, { fields: FIELDS as never }),
    );
    expect(said.unique.email).toMatchObject({ count: 2, records: [{ title: 'One' }, {}] });
    await expect(shape(FIELDS)).rejects.toEqual(code('not_unique', { key: 'email' }));
    await set(two, { email: 'b@example.org' });
    await shape(FIELDS);
    await expect(add({ title: 'Three', email: 'b@example.org' })).rejects.toEqual(
      code('not_unique'),
    );
    const notes = { kind: 'text', key: 'notes', label: 'Notes', long: true, unique: true } as const;
    await expect(shape([...FIELDS, notes])).rejects.toEqual(code('bad_request'));
  });

  it('claims a rule when it applies, for a person and for an agent', async () => {
    const one = await add({ title: 'One', state: 'Draft' });
    const agree = { kind: 'record.update', record: one, values: { state: 'Agreed' } } as const;
    for (const who of [jean, nora])
      await expect(say([agree], manage, who)).rejects.toEqual(
        code('rule_broken', { rule: agreed.name, hold: agreed.hold }),
      );
    await expect(set(one, { state: 'Agreed', price: 0 })).rejects.toEqual(code('rule_broken'));
    await set(one, { state: 'Agreed', price: 12 });
    await expect(set(one, { price: null })).rejects.toEqual(code('rule_broken'));
  });

  it('compares two fields, and lets the empty be', async () => {
    const one = await add({ title: 'One', start: '2026-03-10' });
    await expect(set(one, { end: '2026-03-09T10:00' })).rejects.toEqual(code('rule_broken'));
    // The same day is not before.
    await set(one, { end: '2026-03-10T08:00' });
    await expect(set(one, { start: '2026-03-11' })).rejects.toEqual(code('rule_broken'));
    await set(one, { start: null });
    for (const hold of [
      [{ field: 'price', is: 'over', than: 'rank' }],
      [{ field: 'gone', is: 'filled' }],
      [{ field: 'end', is: 'contains', than: 'start' }],
    ])
      await expect(shape(FIELDS, [{ ...order, hold }])).rejects.toMatchObject({ status: 400 });
  });

  it('leaves the records made before a rule, until what it names moves', async () => {
    await shape(FIELDS);
    const one = await add({ title: 'Old', state: 'Agreed' });
    const said = await inSpace(db, space, (tx) =>
      base.tryRules(tx, manage, model, { fields: FIELDS as never, rules: RULES }),
    );
    expect(said.rules).toEqual({
      agreed: { count: 1, records: [{ id: one, title: 'Old' }] },
      order: { count: 0, records: [] },
    });
    await shape(FIELDS, [agreed, order]);
    await set(one, { title: 'Still here' });
    await expect(set(one, { state: 'Agreed', price: 0 })).rejects.toEqual(code('rule_broken'));
    await set(one, { price: 5 });
  });

  it('holds for who cannot read it, and tells them nothing of what is hidden', async () => {
    const blind: Access = { level: 'manage', models: { [model]: { hidden: ['price'] } } };
    const seen = await inSpace(db, space, (tx) => base.models(tx, blind));
    expect(seen[0]!.rules.map((r) => r.key)).toEqual(['order']);
    await expect(add({ title: 'One', state: 'Agreed' }, blind)).rejects.toEqual(
      expect.objectContaining({ code: 'rule_broken', details: {} }),
    );
    // Their edit of the rules keeps the one they do not see.
    await say([{ kind: 'model.update', model, rules: [] }], blind);
    const all = await inSpace(db, space, (tx) => base.models(tx, manage));
    expect(all[0]!.rules.map((r) => r.key)).toEqual(['agreed']);
  });

  it('is undone like the rest', async () => {
    const change = await shape([title]);
    expect(change.effects[0]!.after).not.toHaveProperty('rules');
    await add({ title: 'One' });
    await inSpace(db, space, (tx) => base.undo(tx, manage, change.id, jean));
    const [now] = await inSpace(db, space, (tx) => base.models(tx, manage));
    expect(now!.rules).toHaveLength(2);
  });
});
