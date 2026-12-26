import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase, type Field } from '@kete/base';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  runMigrations,
  type Scoped,
} from '@kete/core';
import { createTestDatabase, type TestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createViews, usable, View, VIEWS_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const fields = [
  { kind: 'text', key: 'title', label: 'Name' },
  { kind: 'choice', key: 'step', label: 'Step', options: ['idea', 'out'] },
  { kind: 'date', key: 'day', label: 'Day' },
  { kind: 'money', key: 'cost', label: 'Cost' },
] as const;

describe('what is left of a view', () => {
  const model = randomUUID();
  const view = (more: object) => View.parse({ name: 'V', model, ...more });
  const known = fields.map((f) => ({ required: false, ...f })) as unknown as Field[];
  it('holds as it is while its fields are there', () => {
    const plan = view({ shape: 'columns', by: 'step', order: { by: 'created', down: true } });
    expect(usable(plan, known)).toEqual({ view: plan, lost: false });
  });
  it('becomes a table without what its shape needs, and drops what is gone', () => {
    const left = usable(
      view({
        shape: 'columns',
        by: 'step',
        where: [
          { field: 'step', is: 'filled' },
          { field: 'day', is: 'from', value: 'today' },
        ],
        fields: ['step', 'cost'],
      }),
      known.filter((f) => f.key !== 'step'),
    );
    expect(left.lost).toBe(true);
    expect(left.view).toMatchObject({
      shape: 'table',
      fields: ['cost'],
      where: [{ field: 'day' }],
    });
    expect(left.view.by).toBeUndefined();
  });
  it.each([
    [{ shape: 'columns', by: 'day' }],
    [{ shape: 'calendar' }],
    [{ shape: 'timeline', start: 'step' }],
    [{ shape: 'chart' }],
    [{ shape: 'chart', parts: [{ by: 'cost' }] }],
    [{ shape: 'number', measure: { of: 'sum', field: 'step' } }],
    [{ shape: 'gallery', cover: 'title' }],
  ])('does not hold: %j', (more) => {
    expect(usable(view(more), known).lost).toBe(true);
  });
  it.each([
    [{ shape: 'timeline', start: 'day' }],
    [{ shape: 'gallery' }],
    [{ shape: 'number' }],
    [{ shape: 'number', measure: { of: 'min', field: 'day' } }],
    [
      {
        shape: 'chart',
        measure: { of: 'sum', field: 'cost' },
        parts: [{ by: 'day', step: 'month' }],
      },
    ],
  ])('holds: %j', (more) => {
    expect(usable(view(more), known).lost).toBe(false);
  });
});

describe.skipIf(!url)('views', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let model: string;
  let told: number;
  const base = createBase();
  const views = createViews({
    base,
    onChange: () => {
      told++;
      return Promise.resolve();
    },
  });
  const ann = { id: 'ann', manage: true };
  const bob = { id: 'bob', manage: false };
  const as = <T>(viewer: string, job: (tx: Scoped) => Promise<T>) =>
    inSpace(db, space, job, { viewer });
  const refused = (code: string) => expect.objectContaining({ code });
  const keep = (who: typeof ann, view: object = {}, more: object = {}) =>
    as(who.id, (tx) =>
      views.save(tx, manage, who, { view: { name: 'V', model, ...view }, ...more }),
    );
  const names = (who: string) =>
    as(who, async (tx) => (await views.list(tx, manage, model)).map((v) => v.view.name));

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, VIEWS_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  beforeEach(async () => {
    space = randomUUID();
    model = randomUUID();
    told = 0;
    await as('ann', (tx) =>
      base.write(tx, manage, {
        actor: { kind: 'person', id: 'ann' },
        via: 'app',
        ops: [
          {
            kind: 'model.create',
            id: model,
            name: 'Content',
            fields: [...fields].map((f) =>
              f.kind === 'choice' ? { ...f, options: [...f.options] } : f,
            ),
          },
        ],
      }),
    );
  });

  it('keeps, changes, arranges and removes', async () => {
    const one = await keep(ann, { name: 'One', shape: 'columns', by: 'step' });
    const two = await keep(ann, { name: 'Two' });
    expect(await names('bob')).toEqual(['One', 'Two']);
    await as('ann', (tx) => views.arrange(tx, ann, [two.id, one.id]));
    expect(await names('bob')).toEqual(['Two', 'One']);
    const again = await keep(ann, { name: 'Uno' }, { id: one.id, expect: one.version });
    expect(again).toMatchObject({ view: { name: 'Uno', shape: 'table' }, version: 2 });
    // Read before someone else wrote: nothing is lost.
    await expect(keep(ann, { name: 'Late' }, { id: one.id, expect: 1 })).rejects.toEqual(
      refused('changed_since'),
    );
    await as('ann', (tx) => views.remove(tx, ann, two.id));
    expect(await names('ann')).toEqual(['Uno']);
    expect(told).toBe(5);
    await expect(keep(ann, { shape: 'calendar' })).rejects.toEqual(refused('view_incomplete'));
  });

  it('a private one is there for its author alone; everyone’s is changed by its author or who manages', async () => {
    const own = await keep(bob, { name: 'Mine' }, { private: true });
    const shared = await keep(bob, { name: 'Ours' });
    const theirs = await keep(ann, { name: 'Hers' });
    expect(await names('bob')).toEqual(['Mine', 'Ours', 'Hers']);
    expect(await names('ann')).toEqual(['Ours', 'Hers']);
    await expect(keep(ann, {}, { id: own.id })).rejects.toEqual(refused('view_unknown'));
    await expect(as('ann', (tx) => views.remove(tx, ann, own.id))).rejects.toEqual(
      refused('view_unknown'),
    );
    await expect(keep(bob, {}, { id: theirs.id })).rejects.toEqual(refused('not_allowed'));
    await keep(ann, { name: 'Ours, better' }, { id: shared.id });
    expect(await names('bob')).toEqual(['Mine', 'Ours, better', 'Hers']);
  });

  it('says nothing of a field or a model one does not see', async () => {
    await keep(ann, {
      shape: 'columns',
      by: 'step',
      where: [{ field: 'step', is: 'equal', value: 'idea' }],
    });
    const seen = (models: Access['models']) =>
      as('eve', (tx) => views.list(tx, { level: 'read', models }));
    const [left] = await seen({ [model]: { hidden: ['step'] } });
    expect(left!.lost).toBe(true);
    expect(JSON.stringify(left)).not.toContain('step');
    expect(await seen({ [model]: { see: false } })).toEqual([]);
  });

  it('a board gathers views, and loses the one that is removed', async () => {
    const one = await keep(ann, { name: 'One' });
    const two = await keep(ann, { name: 'Two' });
    const board = await as('ann', (tx) =>
      views.saveBoard(tx, ann, {
        about: 'team:x',
        board: { name: 'Week', tiles: [{ view: one.id }, { view: two.id, width: 4 }] },
      }),
    );
    expect(board).toMatchObject({ about: 'team:x', version: 1 });
    await as('ann', (tx) => views.remove(tx, ann, one.id));
    const [left] = await as('bob', (tx) => views.boards(tx));
    expect(left!.tiles).toEqual([{ view: two.id, width: 4 }]);
    await expect(
      as('bob', (tx) => views.saveBoard(tx, bob, { id: board.id, board: { name: 'No' } })),
    ).rejects.toEqual(refused('not_allowed'));
    await as('bob', (tx) => views.saveBoard(tx, bob, { private: true, board: { name: 'Mine' } }));
    expect(await as('ann', async (tx) => (await views.boards(tx)).length)).toBe(1);
    await as('ann', (tx) => views.removeBoard(tx, ann, board.id));
    expect(await as('bob', async (tx) => (await views.boards(tx)).map((b) => b.name))).toEqual([
      'Mine',
    ]);
  });

  it('nothing passes from one space to another', async () => {
    const one = await keep(ann);
    const elsewhere = randomUUID();
    const there = <T>(job: (tx: Scoped) => Promise<T>) =>
      inSpace(db, elsewhere, job, { viewer: 'ann' });
    expect(await there((tx) => views.list(tx, manage))).toEqual([]);
    await expect(there((tx) => views.remove(tx, ann, one.id))).rejects.toEqual(
      refused('view_unknown'),
    );
  });
});
