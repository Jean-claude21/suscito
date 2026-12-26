import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, type Change, createBase } from '@kete/base';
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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTools,
  createWork,
  type Run,
  type Signal,
  toolError,
  type Work,
  WORK_MIGRATIONS,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const field = (kind: string, key: string, more = {}) => ({ kind, key, label: key, ...more });
const coded = (code: string) => expect.objectContaining({ code });

describe.skipIf(!url)('what starts an attribution', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let jean: { kind: 'person'; id: string };
  let signals: Signal[];
  const base = createBase({
    onChange: async (tx: Scoped, change: Change) => work.recordsMoved(tx, change),
  });
  const work: Work = createWork({
    base,
    tell: (_tx, s) => {
      signals.push(s);
    },
    zoneOf: async () => 'Europe/Paris',
  });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);

  let model: string;
  let nora: string;
  let paul: string;

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  beforeEach(async () => {
    space = randomUUID();
    jean = { kind: 'person', id: `jean-${space.slice(0, 8)}` };
    signals = [];
    model = randomUUID();
    await here(async (tx) => {
      await base.write(tx, manage, {
        actor: jean,
        via: 'app',
        ops: [
          {
            kind: 'model.create',
            id: model,
            name: 'Content',
            fields: [
              field('text', 'title'),
              field('text', 'note'),
              field('choice', 'step', {
                options: ['draft', 'review'],
              }),
            ],
          },
        ],
      } as never);
      nora = (await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Nora' } })).id;
      paul = (await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Paul' } })).id;
    });
  });

  const attribution = (name: string, wake: object, holder = nora) =>
    here((tx) =>
      work.saveAttribution(tx, {
        definition: {
          name,
          purpose: 'Do it.',
          holder: { kind: 'agent', id: holder },
          wake,
          result: { fact: name, fields: [{ kind: 'text', key: 'said', label: 'Said' }] },
        },
      }),
    );
  const toReview = (more = {}) => ({
    start: {
      on: 'record',
      model,
      field: 'step',
      where: [{ field: 'step', is: 'equal', value: 'review' }],
      ...more,
    },
  });
  const write = (ops: object[], actor: object = jean, via = 'app') =>
    here((tx) => base.write(tx, manage, { actor, via, ops } as never));
  const create = async (values: object, actor?: object, via?: string) => {
    const id = randomUUID();
    await write([{ kind: 'record.create', model, id, values }], actor, via);
    return id;
  };
  const change = (id: string, values: object, actor?: object) =>
    write([{ kind: 'record.update', record: id, values }], actor);
  const cases = () => here((tx) => work.cases(tx, { kind: 'case' }));
  const story = (id: string) => here((tx) => work.story(tx, id));
  const claim = () => inSystem(db, (tx) => work.claim(tx, jean.id));
  const take = async () => (await claim())!.run;
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input)).catch((e) => {
      const known = toolError(e);
      if (known) return known;
      throw e;
    });

  it('starts when a field takes the value chosen, once, and for nothing else', async () => {
    await attribution('reviewed', toReview());
    const id = await create({ title: 'Launch', step: 'draft' });
    await change(id, { note: 'soon' });
    expect(await cases()).toHaveLength(0);
    await change(id, { step: 'review' });
    const [opened] = await cases();
    expect(opened).toMatchObject({ title: 'Launch', working: 1 });
    const { facts, runs } = await story(opened!.id);
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      name: 'record_moved',
      values: { record: id, model: 'Content', change: 'changed', fields: ['step'] },
    });
    expect(runs).toHaveLength(1);
    // Another field of a record already there is no news.
    await change(id, { note: 'now' });
    expect((await story(opened!.id)).runs).toHaveLength(1);
  });

  it('starts for a record made, not for one that changes', async () => {
    await attribution('welcomed', { start: { on: 'record', model, change: 'created' } });
    const id = await create({ title: 'One' });
    await change(id, { note: 'x' });
    const all = await cases();
    expect(all).toHaveLength(1);
    expect((await story(all[0]!.id)).facts).toHaveLength(1);
  });

  it('takes the work again in the same matter when the record changes once more', async () => {
    await attribution('watched', { start: { on: 'record', model } });
    const id = await create({ title: 'One' });
    await change(id, { note: 'x' });
    const all = await cases();
    expect(all).toHaveLength(1);
    const { runs } = await story(all[0]!.id);
    expect(runs.map((r) => r.state).sort()).toEqual(['dropped', 'ready']);
  });

  it('wakes nobody for an import, for many at once, or for what the agent wrote itself', async () => {
    await attribution('watched', { start: { on: 'record', model } });
    await create({ title: 'Brought' }, jean, 'import');
    await write(
      Array.from({ length: 21 }, (_, i) => ({
        kind: 'record.create',
        model,
        values: { title: `n${i}` },
      })),
    );
    await create({ title: 'Mine' }, { kind: 'agent', id: nora });
    expect(await cases()).toHaveLength(0);
  });

  it('stops two agents that wake each other without end, and asks a person once', async () => {
    await attribution('a', { start: { on: 'record', model } }, nora);
    await attribution('b', { start: { on: 'record', model } }, paul);
    const id = await create({ title: 'Ball' });
    for (let i = 0; i < 8; i++)
      await change(id, { note: `n${i}` }, { kind: 'agent', id: i % 2 ? nora : paul });
    const asks = await here((tx) => work.requests(tx, { state: 'open' }));
    expect(asks.map((a) => a.body.problem)).toEqual(['going_round', 'going_round']);
    expect(await claim()).toBeNull();
  });

  it('refuses a field that is not there, and a name the engine keeps', async () => {
    await expect(attribution('x', toReview({ field: 'nothing' }))).rejects.toThrow();
    await expect(attribution('record_moved', { facts: ['message'] })).rejects.toEqual(
      coded('fact_taken'),
    );
    await expect(attribution('x', {})).rejects.toThrow();
  });

  const ring = async () => {
    const { rings } = await inSystem(db, (tx) => work.tidy(tx));
    for (const r of rings.filter((r) => r.space === space))
      await here((tx) => work.ring(tx, r.attribution));
    return rings.filter((r) => r.space === space).length;
  };
  const daily = { start: { on: 'time', every: 'day', hour: 9, zone: 'Europe/Paris' } };

  it('starts at its hour, once for all those missed, and sets the next', async () => {
    const { id } = await attribution('morning', daily);
    expect(signals).toContainEqual({ kind: 'due', at: expect.any(Date) });
    expect(await ring()).toBe(0);
    await here((tx) =>
      tx.query(`update alarms set at = now() - interval '3 days' where attribution_id = $1`, [id]),
    );
    expect(await ring()).toBe(1);
    expect(await ring()).toBe(0);
    const all = await cases();
    expect(all).toHaveLength(1);
    expect((await story(all[0]!.id)).facts[0]!.name).toBe('hour_came');
    const { rows } = await here((tx) => tx.query<{ at: Date }>('select at from alarms'));
    expect(rows[0]!.at.getTime()).toBeGreaterThan(Date.now());
  });

  it('starts at once when a person asks, and never once removed', async () => {
    const { id } = await attribution('morning', daily);
    await here((tx) => work.startNow(tx, id, jean));
    expect(await cases()).toHaveLength(1);
    await here((tx) => work.removeAttribution(tx, id));
    const { rowCount } = await here((tx) => tx.query('select 1 from alarms'));
    expect(rowCount).toBe(0);
    await expect(here((tx) => work.startNow(tx, id, jean))).rejects.toEqual(coded('not_at_a_time'));
  });

  const due = () =>
    here((tx) =>
      tx.query(`update runs set not_before = now() - interval '1 second' where back is not null`),
    );

  it('lets an agent stop, come back by itself, and give its result', async () => {
    await attribution('morning', daily).then(({ id }) => here((tx) => work.startNow(tx, id, jean)));
    const run = await take();
    const told = await call(run, 'come_back', { in_minutes: 60, why: 'See whether they answered' });
    expect(told.text).toMatch(/^You will be called/);
    expect(await claim()).toBeNull();
    const [item] = await cases();
    expect(item).toMatchObject({ working: 0, back: expect.any(Date) });
    await due();
    const again = await take();
    expect(again.id).toBe(run.id);
    expect(JSON.parse((await call(again, 'read_case')).text).why_you_are_called[0]).toContain(
      'See whether they answered',
    );
    expect((await call(again, 'publish_result', { said: 'done' })).text).toMatch(/^Accepted/);
  });

  it('drops the return when something new happens before', async () => {
    await attribution('answered', { facts: ['message'] });
    const { id } = await here((tx) => work.openCase(tx, { title: 'M', by: jean }));
    const say = (body: string) =>
      here((tx) =>
        work.publish(tx, { case: id, name: 'message', values: { body }, by: jean, outside: true }),
      );
    await say('one');
    await call(await take(), 'come_back', { in_minutes: 4000, why: 'later' });
    await say('two');
    const { runs } = await story(id);
    expect(runs.map((r) => r.state).sort()).toEqual(['dropped', 'ready']);
    expect((await take()).back).toBeNull();
  });

  it('reminds in a talk: seen, cancelled, moved up, and told to whoever is away', async () => {
    const { id } = await here((tx) =>
      work.open(tx, { by: jean, with: [{ kind: 'agent', id: nora }] }),
    );
    await here((tx) => work.say(tx, { case: id, actor: jean, text: 'Remind me on Thursday' }));
    const run = await take();
    const past = await call(run, 'come_back', { at: '2020-01-01T09:00', why: 'x' });
    expect(past.refused).toBe(true);
    expect((await call(run, 'come_back', { in_minutes: 90, why: 'Call Paul' })).text).toBe(
      'Noted.',
    );
    expect((await call(run, 'come_back', { in_minutes: 95, why: 'Other' })).text).toBe('Noted.');
    const read = JSON.parse((await call(run, 'read_case')).text);
    expect(read.you_come_back_later).toHaveLength(2);
    const other = read.you_come_back_later.find((r: { why: string }) => r.why === 'Other').id;
    expect((await call(run, 'forget_return', { id: other })).text).toBe('Cancelled.');
    const end = (r: Run, said: string) =>
      here((tx) => work.finish(tx, r.id, { how: 'done', said }));
    await end(run, 'I will.');
    // Talking meanwhile does not take the reminder away.
    await here((tx) => work.say(tx, { case: id, actor: jean, text: 'Thanks' }));
    await end(await take(), 'You are welcome.');
    expect(signals.some((s) => s.kind === 'came_back')).toBe(false);
    const waiting = (await story(id)).runs.find((r) => r.state === 'ready')!;
    expect(waiting.back).toBe('Call Paul');
    await here((tx) => work.goOn(tx, id, waiting.id, 'now'));
    await end(await take(), 'Call Paul.');
    expect(signals).toContainEqual({ kind: 'came_back', case: id, with: 'reminder' });
    await expect(here((tx) => work.goOn(tx, id, waiting.id, 'never'))).rejects.toEqual(
      coded('return_unknown'),
    );
  });
});
