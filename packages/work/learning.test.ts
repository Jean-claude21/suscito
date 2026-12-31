import { randomUUID } from 'node:crypto';
import { BASE_MIGRATIONS, createBase, type Field, Fields } from '@kete/base';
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
import { createTools, createWork, type Run, type Signal, WORK_MIGRATIONS } from './index.ts';
import { byHand } from './corrections.ts';
import { edited } from './skill-versions.ts';

const url = testDatabaseUrl();
const text = (key: string) => ({ kind: 'text', key, label: key, required: true }) as const;

describe('small changes of a text', () => {
  it('replaces the exact passage, adds at the end, and says what it cannot do', () => {
    const now = '1. Read.\n2. Price by hour.';
    expect(edited(now, [{ replace: 'by hour', with: 'by day, $& kept' }])).toEqual({
      text: '1. Read.\n2. Price by day, $& kept.',
    });
    expect(edited(now, [{ replace: '', with: '3. Add the delivery.' }])).toEqual({
      text: `${now}\n3. Add the delivery.`,
    });
    expect(edited(now, [{ replace: 'by week', with: 'x' }])).toHaveProperty('wrong');
    expect(edited('a a', [{ replace: 'a', with: 'b' }])).toHaveProperty('wrong');
    expect(edited(now, [{ replace: '', with: ' ' }])).toHaveProperty('wrong');
  });
});

describe('what someone wrote', () => {
  it('leaves out of a line what is worked out from the rest', () => {
    const field = {
      kind: 'lines',
      key: 'lines',
      label: 'Lines',
      columns: [
        { kind: 'number', key: 'quantity', label: 'Quantity' },
        { kind: 'money', key: 'price', label: 'Price' },
        {
          kind: 'money',
          key: 'amount',
          label: 'Amount',
          calc: { do: 'multiply', of: ['quantity', 'price'] },
        },
      ],
    } as unknown as Field;
    const price = { amount: '2.00', currency: 'EUR' };
    expect(byHand(field, [{ quantity: 2, price, amount: price }])).toEqual([
      { quantity: 2, price },
    ]);
    expect(byHand(field, undefined)).toBeUndefined();
  });
});

describe.skipIf(!url)('a correction reaches the skill', () => {
  const space = randomUUID();
  const owner = `owner-${space.slice(0, 8)}`;
  const ada = { kind: 'person', id: 'ada' } as const;
  const all = { level: 'manage' } as const;
  const signals: Signal[] = [];
  let test: TestDatabase;
  let db: Database;
  let quote: string;
  let skill: string;
  let writes: string;
  const work = createWork({
    base: createBase(),
    actions: [{ name: 'send', title: 'Sends', fields: Fields.parse([text('to'), text('body')]) }],
    tell: (_tx, s) => void signals.push(s),
  });
  const base = createBase({ onChange: work.recordsMoved });
  const tools = createTools(work, base);
  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  const take = async () => (await inSystem(db, (tx) => work.claim(tx, owner)))?.run;
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input));
  const change = (record: string, values: Record<string, unknown>, by: object = ada) =>
    here((tx) =>
      base.write(tx, all, {
        actor: by as never,
        via: 'app',
        ops: [{ kind: 'record.update', record, values }],
      }),
    );
  const learners = () =>
    here(
      async (tx) =>
        (
          await tx.query<{ id: string; state: string }>(
            'select id, state from runs where learns is not null order by position',
          )
        ).rows,
    );
  const now = () =>
    here((tx) =>
      tx.query(`update runs set not_before = now() where learns is not null and state = 'ready'`),
    );
  const opened = () => here((tx) => work.requests(tx, { state: 'open' }));
  const well = async () => (await here((tx) => work.reliability(tx, skill))).get(skill);
  /** An empty quote that the agent fills by following its skill. */
  const quoted = async (price: string) => {
    const made = await here((tx) =>
      base.write(tx, all, {
        actor: ada,
        via: 'app',
        ops: [{ kind: 'record.create', model: quote, values: { title: `Quote ${price}` } }],
      }),
    );
    const record = made.effects[0]!.id;
    const run = (await take())!;
    await call(run, 'open_skill', { skill: 'Write a quote' });
    await call(run, 'save_record', {
      record,
      values: { price: { amount: price, currency: 'EUR' }, days: 3 },
    });
    await call(run, 'publish_result', { said: 'done' });
    await here((tx) => work.finish(tx, run.id, { how: 'done' }));
    return { record, run };
  };

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
    await here(async (tx) => {
      const made = await base.write(tx, all, {
        actor: ada,
        via: 'app',
        ops: [
          {
            kind: 'model.create',
            name: 'Quote',
            fields: [
              text('title'),
              { kind: 'money', key: 'price', label: 'Price' },
              { kind: 'number', key: 'days', label: 'Days' },
              { kind: 'text', key: 'note', label: 'Note' },
              {
                kind: 'choice',
                key: 'step',
                label: 'Step',
                options: ['Draft', 'Sent'],
                step: true,
              },
            ],
            freeze: { field: 'step', at: ['Sent'], open: [] },
          },
        ],
      });
      quote = made.effects[0]!.id;
      const method = '1. Read the need.\n2. Price the furniture.';
      skill = (await work.saveSkill(tx, { name: 'Write a quote', text: method }, { by: ada })).id;
      const tom = await work.saveAgent(tx, {
        owner,
        definition: { name: 'Tom', skills: [skill] },
      });
      writes = (
        await work.saveAttribution(tx, {
          definition: {
            name: 'Fill the quote',
            purpose: 'Fill it.',
            holder: { kind: 'agent', id: tom.id },
            wake: { start: { on: 'record', model: quote, change: 'created' } },
            result: { fact: 'filled', fields: [text('said')] },
          },
        })
      ).id;
      expect(writes).toBeTruthy();
    });
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });

  let first: Awaited<ReturnType<typeof quoted>>;
  it('counts only what a person looked at, and what they changed of what it wrote', async () => {
    first = await quoted('100');
    expect(await well()).toMatchObject({ now: { works: 1, seen: 0, corrected: 0 } });
    // Moving it on, and filling what it left empty, corrects nothing.
    await change(first.record, { step: 'Draft', note: 'By the window' });
    expect(await well()).toMatchObject({ now: { works: 1, seen: 1, corrected: 0 } });
    expect(await learners()).toEqual([]);
    await change(first.record, { price: { amount: '120', currency: 'EUR' } });
    await change(first.record, { price: { amount: '130', currency: 'EUR' } });
    const [c, ...more] = await here((tx) => work.correctedIn(tx, [first.run.id]));
    expect(more).toEqual([]);
    expect(c).toMatchObject({ key: 'price', was: { amount: '100.00' }, now: { amount: '130.00' } });
    expect(await well()).toMatchObject({ now: { corrected: 1 }, last: [{ corrected: true }] });
    // Two corrections of the same work: it is called once, later.
    expect(await learners()).toHaveLength(1);
    expect(await take()).toBeUndefined();
  });
  it('forgets a correction that was taken back', async () => {
    const other = await quoted('50');
    await change(other.record, { days: 9 });
    await change(other.record, { days: 3 });
    expect(await here((tx) => work.correctedIn(tx, [other.run.id]))).toEqual([]);
    await here((tx) => tx.query(`delete from runs where learns = $1`, [other.run.id]));
  });

  let asked: string;
  it('proposes a small change, and nothing else', async () => {
    await now();
    const run = (await take())!;
    expect(run.learns).toBe(first.run.id);
    const names = await here(async (tx) =>
      tools.list(await work.current(tx, run.id)).map((t) => t.name),
    );
    expect(names).toEqual(['read_case', 'propose_skill_change', 'nothing_to_learn']);
    const told = await here(async (tx) =>
      tools.brief(tx, await work.current(tx, run.id), 'today', 'English'),
    );
    expect(told).toContain('2. Price the furniture.');
    expect(told).toMatch(/Price: you wrote .*100.*they kept .*130/);
    const propose = (replace: string, next: string) =>
      call(run, 'propose_skill_change', {
        skill: 'Write a quote',
        changes: [{ replace, with: next }],
        because: 'The delivery was missing.',
      });
    expect((await propose('Price it', 'x')).refused).toBe(true);
    expect((await call(run, 'save_record', {})).refused).toBe(true);
    expect((await propose('', '3. Add 30 for the delivery.')).refused).toBeFalsy();
    await here((tx) => work.finish(tx, run.id, { how: 'done', said: 'I proposed it.' }));
    const story = await here((tx) => work.story(tx, run.case));
    expect(story.messages).toEqual([]);
    const waits = await opened();
    expect(waits).toMatchObject([{ kind: 'skill', person: owner, body: { skill } }]);
    asked = waits[0]!.id;
    // Until someone decides, nothing changed.
    expect((await here((tx) => work.skill(tx, skill))).version).toBe(1);
    // Another correction meanwhile waits for that decision.
    await change(first.record, { days: 4 });
    expect((await learners()).filter((l) => l.state === 'ready')).toEqual([]);
  });

  it('tries it on works of before, on the records as they were, and compares', async () => {
    await change(first.record, { step: 'Sent' });
    const id = String((await here((tx) => work.request(tx, asked))).body.change);
    const made = await here((tx) => work.tryChange(tx, id, ada));
    expect(made).toHaveLength(2);
    await expect(here((tx) => work.tryChange(tx, id, ada))).rejects.toEqual(coded('already_tried'));
    const run = (await take())!;
    // As it was before the agent came: empty, and not sent.
    const seen = await call(run, 'read_record', { record: first.record });
    expect(seen.text).not.toContain('price');
    expect(seen.text).not.toContain('Sent');
    expect((await call(run, 'open_skill', { skill: 'Write a quote' })).text).toContain('3. Add 30');
    await call(run, 'save_record', {
      record: first.record,
      values: { price: { amount: '130', currency: 'EUR' }, days: 3 },
    });
    await call(run, 'publish_result', { said: 'done' });
    await here((tx) => work.finish(tx, run.id, { how: 'done' }));
    const [one, two] = await here((tx) => work.changeTried(tx, id));
    expect(one).toMatchObject({ work: first.run.id, state: 'done', corrected: 2 });
    expect(one!.compared.map((c) => [c.key, c.verdict])).toEqual([
      ['price', 'right'],
      ['days', 'still'],
    ]);
    expect(two!.state).toBe('working');
    // Nothing of it stays, and a trial counts for nothing.
    expect((await here((tx) => base.get(tx, all, first.record))).values).toMatchObject({
      step: 'Sent',
      days: 4,
    });
    expect((await well())!.all.works).toBe(2);
  });

  it('becomes the next version once accepted, and one can go back', async () => {
    const accept = { do: 'accept', values: { text: 'x', version: 7 } } as const;
    await expect(here((tx) => work.answer(tx, asked, ada, all, accept))).rejects.toEqual(
      coded('skill_moved'),
    );
    await here((tx) => work.answer(tx, asked, ada, all, { do: 'accept' }));
    const is = await here((tx) => work.skill(tx, skill));
    expect(is).toMatchObject({ version: 2, text: expect.stringContaining('3. Add 30') });
    const past = await here((tx) => work.skillVersions(tx, skill));
    expect(past.map((v) => [v.version, v.because, v.actor?.id])).toEqual([
      [2, 'The delivery was missing.', 'ada'],
      [1, '', 'ada'],
    ]);
    expect(await well()).toMatchObject({ now: { works: 0 }, all: { works: 2, corrected: 1 } });
    // The same again is no version.
    await here((tx) => work.saveSkill(tx, is, { by: ada }));
    expect((await here((tx) => work.skill(tx, skill))).version).toBe(2);
  });

  it('is called again for what comes next, and may say there is nothing', async () => {
    const next = await quoted('200');
    await change(next.record, { days: 5 });
    await now();
    let run = await take();
    while (run && run.learns !== next.run.id) run = await take();
    const told = await here(async (tx) =>
      tools.brief(tx, await work.current(tx, run!.id), 'today', 'English'),
    );
    expect(told).toContain('Days: you wrote 3; they kept 5');
    // What was decided on is not told again.
    expect(told).not.toMatch(/they kept .*130/);
    await call(run!, 'nothing_to_learn');
    await here((tx) => work.finish(tx, run!.id, { how: 'done' }));
    expect(await opened()).toEqual([]);
  });

  it('is corrected while the agent is still at it, and neither waits for the other', async () => {
    const made = await here((tx) =>
      base.write(tx, all, {
        actor: ada,
        via: 'app',
        ops: [{ kind: 'record.create', model: quote, values: { title: 'At once' } }],
      }),
    );
    const record = made.effects[0]!.id;
    const run = (await take())!;
    await call(run, 'open_skill', { skill: 'Write a quote' });
    await call(run, 'save_record', { record, values: { days: 3 } });
    // The agent has its matter in hand, a person corrects the record, then the agent writes in it again.
    let corrects: Promise<unknown> | undefined;
    await here(async (tx) => {
      const now = await work.current(tx, run.id);
      corrects = change(record, { days: 6 });
      await corrects;
      await tools.call(tx, now, 'save_record', { record, values: { note: 'More' } });
    });
    const { rows } = await here((tx) => tx.query('select 1 from runs where learns = $1', [run.id]));
    expect(rows).toHaveLength(1);
  });
});
