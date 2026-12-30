import { randomUUID } from 'node:crypto';
import { CORE_MIGRATIONS, createDatabase, type Database, inSpace, runMigrations } from '@kete/core';
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Access,
  BASE_MIGRATIONS,
  type Change,
  createBase,
  type OpInput,
  type WriteRequest,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const jean = { kind: 'person', id: 'jean' } as const;
const ada = { kind: 'person', id: 'ada' } as const;
const nora = { kind: 'agent', id: 'nora' } as const;

describe.skipIf(!url)('going back', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let heard: Change[] = [];
  const base = createBase({ onChange: async (_tx, change) => void heard.push(change) });
  const here = <T>(job: Parameters<typeof inSpace<T>>[2]) => inSpace(db, space, job);
  const say = (ops: OpInput[], more: Partial<WriteRequest> = {}, access = manage) =>
    here((tx) => base.write(tx, access, { actor: jean, via: 'app', ops, ...more }));
  const get = (id: string, access = manage) => here((tx) => base.get(tx, access, id));
  const code = (is: string) => expect.objectContaining({ code: is });

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  let model: string;
  beforeEach(async () => {
    space = randomUUID();
    model = randomUUID();
    await say([
      {
        kind: 'model.create',
        id: model,
        name: 'Book',
        fields: [
          { kind: 'text', key: 'title', label: 'Title' },
          { kind: 'text', key: 'place', label: 'Place' },
          { kind: 'text', key: 'code', label: 'Code', unique: true },
          { kind: 'number', key: 'cost', label: 'Cost' },
          { kind: 'serial', key: 'no', label: 'No', prefix: 'B' },
          { kind: 'choice', key: 'state', label: 'State', options: ['draft', 'sent'] },
        ],
        freeze: { field: 'state', at: ['sent'], open: [] },
      },
    ]);
    heard = [];
  });
  const add = async (values: Record<string, unknown>, more: Partial<WriteRequest> = {}) => {
    const id = randomUUID();
    const change = await say([{ kind: 'record.create', id, model, values }], more);
    return { id, change };
  };
  /** What a person said is replaced by an agent with someone's agreement only: it is given here. */
  const set = async (
    record: string,
    values: Record<string, unknown>,
    more: Partial<WriteRequest> = {},
  ) => {
    const change = await say([{ kind: 'record.update', record, values }], more);
    if (change.state === 'applied') return change;
    return here((tx) => base.decide(tx, manage, change.id, { by: jean, accept: true }));
  };
  /** As if it had been done that many minutes ago. */
  const ago = (change: Change, minutes: number) =>
    here((tx) =>
      tx.query(`update changes set at = now() - make_interval(mins => $2) where id = $1`, [
        change.id,
        minutes,
      ]),
    );
  const versions = (id: string, access = manage) => here((tx) => base.versions(tx, access, id));
  const back = (ids: string[], dry = false) =>
    here((tx) => base.takeBack(tx, manage, jean, ids, { dry }));

  it('13. tells the versions: what one writes in a row is one', async () => {
    const { id, change } = await add({ title: 'A' });
    await ago(change, 60);
    await ago(await set(id, { place: 'Shelf' }), 40);
    await ago(await set(id, { place: 'Shelf 2' }), 38);
    await ago(await set(id, { place: 'Shop' }, { actor: ada }), 37);
    const gone = await set(id, { title: 'B' });
    await ago(gone, 20);
    await here((tx) => base.undo(tx, manage, gone.id, ada));
    const all = await versions(id);
    expect(all.map((v) => [v.actor.id, v.values['title'], v.values['place']])).toEqual([
      ['jean', 'A', undefined],
      ['jean', 'A', 'Shelf 2'],
      ['ada', 'A', 'Shop'],
      ['jean', 'B', 'Shop'],
      ['ada', 'A', 'Shop'],
    ]);
    expect(all.at(-1)!.via).toBe('back');
  });

  it('14 and 15. writes a version again, and never what is not theirs to write', async () => {
    const { id, change } = await add({ title: 'A', place: 'Shelf', cost: 3 });
    const number = (await get(id)).values['no'];
    await ago(change, 60);
    await set(id, { title: 'B', place: null, cost: 9 }, { actor: ada });
    const access: Access = { level: 'write', models: { [model]: { hidden: ['cost'] } } };
    const [first] = await versions(id, access);
    expect(first!.values['cost']).toBeUndefined();
    const done = await here((tx) =>
      base.restore(tx, access, jean, { record: id, version: first!.id }),
    );
    expect(done).toMatchObject({ via: 'back', state: 'applied' });
    expect((await get(id)).values).toMatchObject({ title: 'A', place: 'Shelf', cost: 9 });
    expect((await get(id)).values['no']).toBe(number);
    expect(await versions(id)).toHaveLength(3);
    const again = here((tx) => base.restore(tx, access, jean, { record: id, version: first!.id }));
    await expect(again).rejects.toEqual(code('same_version'));
    await set(id, { state: 'sent' });
    const frozen = here((tx) => base.restore(tx, manage, jean, { record: id, version: change.id }));
    await expect(frozen).rejects.toEqual(code('record_frozen'));
    const late = here((tx) =>
      base.restore(tx, manage, jean, { record: id, version: change.id, expect: 1 }),
    );
    await expect(late).rejects.toEqual(code('changed_since'));
  });

  it('16 to 19. takes back what an agent did, and leaves what others did since', async () => {
    const by = { actor: nora };
    const made = await add({ title: 'Made by Nora' }, by);
    const whole = await add({ title: 'Whole', place: 'Shelf' });
    const w1 = await set(whole.id, { place: 'X' }, by);
    const w2 = await set(whole.id, { place: 'Y' }, by);
    const part = await add({ title: 'Part', place: 'Shelf' });
    const p = await set(part.id, { title: 'Changed', place: 'X' }, by);
    await set(part.id, { title: 'Corrected' }, { actor: ada });
    const kept = await add({ title: 'Kept' });
    const k = await set(kept.id, { title: 'By Nora' }, by);
    await set(kept.id, { title: 'By Ada' }, { actor: ada });
    const sent = await add({ title: 'Sent' });
    const s = await set(sent.id, { place: 'X' }, by);
    await set(sent.id, { state: 'sent' }, { actor: ada });
    const ids = [s, k, p, w2, w1, made.change].map((c) => c.id);
    heard = [];
    const seen = await back(ids, true);
    expect(heard).toEqual([]);
    expect((await get(whole.id)).values['place']).toBe('Y');
    const short = (all: Awaited<ReturnType<typeof back>>) =>
      all.map(({ how, why, since, back }) => [how, why, since?.id, back]);
    expect(short(seen)).toEqual([
      ['kept', 'record_frozen', undefined, undefined],
      ['kept', 'changed_since', 'ada', undefined],
      ['part', 'changed_since', 'ada', { [part.id]: ['place'] }],
      ['whole', undefined, undefined, undefined],
      ['whole', undefined, undefined, undefined],
      ['whole', undefined, undefined, undefined],
    ]);
    const done = await back(ids);
    expect(short(done)).toEqual(short(seen));
    expect((await get(whole.id)).values['place']).toBe('Shelf');
    expect((await get(part.id)).values).toMatchObject({ title: 'Corrected', place: 'Shelf' });
    expect((await get(kept.id)).title).toBe('By Ada');
    expect((await get(sent.id)).values['place']).toBe('X');
    await expect(get(made.id)).rejects.toEqual(code('record_unknown'));
    expect(heard).toHaveLength(4);
  });

  it('17. keeps a value that another record took since', async () => {
    const one = await add({ title: 'One', code: 'K1' });
    const freed = await set(one.id, { code: 'K2' }, { actor: nora });
    await add({ title: 'Two', code: 'K1' }, { actor: ada });
    expect(await back([freed.id])).toMatchObject([{ how: 'kept', why: 'not_unique' }]);
    expect((await get(one.id)).values['code']).toBe('K2');
  });

  it('10. reads what happened without a hole or a double, even at the same moment', async () => {
    const all: string[] = [];
    for (let i = 0; i < 7; i++)
      all.push((await add({ title: `N${i}` }, { actor: i % 2 ? nora : jean })).change.id);
    await here((tx) => tx.query(`update changes set at = '2026-05-04T10:00:00.123456Z'`));
    const read = async (more: Parameters<typeof base.past>[2]) => {
      const got: string[] = [];
      let before: NonNullable<typeof more>['before'];
      do {
        const page = await here((tx) => base.past(tx, manage, { ...more, before, limit: 2 }));
        got.push(...page.changes.map((c) => c.id));
        before = page.last ?? undefined;
      } while (before);
      return got;
    };
    const everything = await read({});
    expect(new Set(everything).size).toBe(8);
    expect(everything).toHaveLength(8);
    expect(await read({ who: 'nora' })).toHaveLength(3);
    expect(await read({ kind: 'person' })).toHaveLength(5);
    expect(await read({ since: new Date('2026-05-05') })).toEqual([]);
    expect(await read({ until: new Date('2026-05-05') })).toHaveLength(8);
    expect(all.every((id) => everything.includes(id))).toBe(true);
  });
});
