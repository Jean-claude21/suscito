import { randomUUID } from 'node:crypto';
import { type Access, BASE_MIGRATIONS, createBase, Fields } from '@kete/base';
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
  type Ask,
  createTools,
  createWork,
  type Run,
  type Signal,
  toolError,
  WORK_MIGRATIONS,
} from './index.ts';

const url = testDatabaseUrl();
const manage: Access = { level: 'manage' };
const text = (key: string, required = true) =>
  ({ kind: 'text', key, label: key, required }) as const;

describe.skipIf(!url)('work', () => {
  let test: TestDatabase;
  let db: Database;
  let space: string;
  let jean: { kind: 'person'; id: string };
  let signals: Signal[];
  let away: Record<string, string>;
  const base = createBase();
  const work = createWork({
    base,
    actions: [
      {
        name: 'send',
        title: 'Sends a message',
        fields: Fields.parse([text('to'), text('body')]),
        others: [{ name: 'kept', told: 'kept by a person: not sent' }],
      },
    ],
    tell: (_tx, s) => {
      signals.push(s);
    },
    answersFor: async (_tx, person) => away[person] ?? person,
  });
  const tools = createTools(work, base);

  const here = <T>(f: (tx: Scoped) => Promise<T>) => inSpace(db, space, f);
  const coded = (code: string) => expect.objectContaining({ code });
  let reader: string;
  let writer: string;

  /** message → need (reader) → answer (writer), who may send with a person's word. */
  const setup = (
    more: { review?: boolean; rights?: Record<string, 'alone' | 'ask' | 'never'> } = {},
  ) =>
    here(async (tx) => {
      reader = (await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Nora' } })).id;
      writer = (await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Paul' } })).id;
      const need = await work.saveAttribution(tx, {
        definition: {
          name: 'Understand',
          purpose: 'Say what is asked.',
          holder: { kind: 'agent', id: reader },
          wake: { facts: ['message'] },
          result: { fact: 'need', fields: [text('what'), text('when', false)] },
        },
      });
      await work.saveAttribution(tx, {
        definition: {
          name: 'Answer',
          purpose: 'Answer them.',
          holder: { kind: 'agent', id: writer },
          wake: { facts: ['need'] },
          result: { fact: 'answered', fields: [text('summary')], review: more.review ?? false },
          rights: more.rights ?? {},
        },
      });
      return need;
    });
  const message = (id: string, body: string, once?: string) =>
    here((tx) =>
      work.publish(tx, {
        case: id,
        name: 'message',
        values: { body },
        by: { kind: 'system', id: 'door' },
        outside: true,
        ...(once ? { once } : {}),
      }),
    );
  const open = async (body = 'Hello') => {
    const { id } = await here((tx) => work.openCase(tx, { title: 'Matter', by: jean }));
    await message(id, body);
    return id;
  };
  const claim = () => inSystem(db, (tx) => work.claim(tx, jean.id));
  const take = async () => {
    const got = await claim();
    if (!got) throw new Error('nothing to do');
    return got.run;
  };
  const call = (run: Run, name: string, input: Record<string, unknown> = {}) =>
    here(async (tx) => tools.call(tx, await work.current(tx, run.id), name, input)).catch((e) => {
      const known = toolError(e);
      if (known) return known;
      throw e;
    });
  const publish = (run: Run, values: Record<string, unknown>) =>
    call(run, 'publish_result', values);
  const asks = (state: Ask['state'] = 'open') => here((tx) => work.requests(tx, { state }));
  const answer = (ask: Ask, given: Parameters<typeof work.answer>[4]) =>
    here((tx) => work.answer(tx, ask.id, jean, manage, given));
  const story = (id: string) => here((tx) => work.story(tx, id));

  beforeAll(async () => {
    test = await createTestDatabase(url!);
    db = createDatabase(test.url);
    await runMigrations(db, [CORE_MIGRATIONS, BASE_MIGRATIONS, WORK_MIGRATIONS]);
  });
  afterAll(async () => {
    await db?.end();
    await test?.drop();
  });
  beforeEach(() => {
    space = randomUUID();
    jean = { kind: 'person', id: `jean-${space.slice(0, 8)}` };
    signals = [];
    away = {};
  });

  it('goes from a message to an accepted action, each step waking the next', async () => {
    await setup();
    const id = await open('I need a table');
    expect(signals).toContainEqual({ kind: 'run.ready', owner: jean.id });
    const first = await take();
    expect(first.agent).toBe(reader);
    expect(await claim()).toBeNull();
    const read = JSON.parse((await call(first, 'read_case')).text);
    expect(read.facts[0]).toMatchObject({
      from_outside: expect.any(String),
      values: { body: 'I need a table' },
    });
    expect((await publish(first, { what: 'a table' })).text).toMatch(/^Accepted/);
    const second = await take();
    expect(second.agent).toBe(writer);
    expect((await call(second, 'act_send', { to: 'a@b.c', body: 'Here' })).text).toMatch(/person/);
    await publish(second, { summary: 'done' });
    const [ask] = await asks();
    expect(ask).toMatchObject({ kind: 'action', person: jean.id });
    await answer(ask!, { do: 'accept', values: { body: 'Here it is' } });
    const ready = signals.find((s) => s.kind === 'action.ready')!;
    const action = await here((tx) => work.begin(tx, ready.action));
    expect(action!.input).toEqual({ to: 'a@b.c', body: 'Here it is' });
    // Taken once only.
    expect(await here((tx) => work.begin(tx, ready.action))).toBeNull();
    await here((tx) => work.ended(tx, action!.id, { state: 'done' }));
    const end = await story(id);
    expect(end.facts.map((f) => f.name)).toEqual(['message', 'need', 'answered', 'send_done']);
    await expect(answer(ask!, { do: 'accept' })).rejects.toEqual(coded('already_decided'));
  });

  it('does not repeat a message received twice', async () => {
    await setup();
    const id = await open();
    await message(id, 'Again', 'mail-1');
    await message(id, 'Again', 'mail-1');
    expect((await story(id)).facts).toHaveLength(2);
  });

  it('refuses a wrong result, then calls a person after three', async () => {
    await setup();
    const id = await open();
    const run = await take();
    expect(await publish(run, {})).toMatchObject({
      refused: true,
      text: expect.stringContaining('what: required'),
    });
    await publish(run, { nope: 1 });
    expect((await publish(run, {})).text).toMatch(/Stop/);
    expect(await publish(run, { what: 'late' })).toMatchObject({ refused: true });
    const [ask] = await asks();
    expect(ask).toMatchObject({ kind: 'trouble', body: { problem: 'result_refused' } });
    // The person does it by hand, and the rest goes on.
    await answer(ask!, { do: 'accept', values: { what: 'by hand' } });
    expect((await story(id)).facts.at(-1)).toMatchObject({
      name: 'need',
      values: { what: 'by hand' },
    });
    expect((await take()).agent).toBe(writer);
  });

  describe('when the matter changes on the way', () => {
    const upToAsk = async () => {
      const id = await open('one');
      await publish(await take(), { what: 'a table' });
      const second = await take();
      await call(second, 'act_send', { to: 'a@b.c', body: 'one table' });
      await publish(second, { summary: 's' });
      return { id, ask: (await asks())[0]! };
    };
    it('holds the question, then withdraws it if the need changed', async () => {
      await setup();
      const { ask } = await upToAsk();
      await message(ask.case!, 'two tables in fact');
      await expect(answer(ask, { do: 'accept' })).rejects.toEqual(coded('on_hold'));
      await publish(await take(), { what: 'two tables' });
      await expect(answer(ask, { do: 'accept' })).rejects.toEqual(coded('outdated'));
      const seen = await story(ask.case!);
      expect(seen.requests.map((r) => r.state)).toEqual(['withdrawn']);
      expect(seen.actions.map((a) => a.state)).toEqual(['withdrawn']);
      const again = await take();
      expect(again.woken).toEqual([{ name: 'need', version: 2 }]);
      // The next pass must not take the withdrawn answer for a sent one.
      expect((await call(again, 'read_case')).text).toContain('never done');
      expect((await call(again, 'act_send', { to: 'a@b.c', body: 'one table' })).text).toMatch(
        /person/,
      );
    });
    it('lets it stand if the need is the same', async () => {
      await setup();
      const { id, ask } = await upToAsk();
      await message(id, 'thank you');
      await publish(await take(), { what: 'a table' });
      expect(await claim()).toBeNull();
      await answer(ask, { do: 'accept' });
      expect(signals.some((s) => s.kind === 'action.ready')).toBe(true);
    });
    it('stops the one at work on what is no longer true', async () => {
      await setup();
      const id = await open('one');
      const run = await take();
      await message(id, 'two');
      expect(await publish(run, { what: 'one' })).toMatchObject({ refused: true });
      expect((await story(id)).runs[0]!.state).toBe('dropped');
      expect((await take()).woken).toEqual([{ name: 'message', version: 2 }]);
    });
  });

  it('never does twice the same act for the same reason', async () => {
    await setup({ rights: { send: 'alone' } });
    await open();
    await publish(await take(), { what: 'x' });
    const run = await take();
    const input = { to: 'a@b.c', body: 'Hi' };
    await call(run, 'act_send', input);
    expect((await call(run, 'act_send', { body: 'Hi', to: 'a@b.c' })).text).toMatch(/already/);
    // The machine stops; another pass begins and does the same.
    await here((tx) => work.finish(tx, run.id, { how: 'error' }));
    await inSystem(db, (tx) =>
      tx.query('update runs set not_before = null where id = $1', [run.id]),
    );
    expect((await call(await take(), 'act_send', input)).text).toMatch(/already/);
    expect(signals.filter((s) => s.kind === 'action.ready')).toHaveLength(1);
  });

  it('asks a person when nobody knows whether it happened', async () => {
    await setup({ rights: { send: 'alone' } });
    const id = await open();
    await publish(await take(), { what: 'x' });
    await call(await take(), 'act_send', { to: 'a@b.c', body: 'Hi' });
    const { action } = signals.find((s) => s.kind === 'action.ready')!;
    await here((tx) => work.begin(tx, action));
    const left = await inSystem(db, (tx) => work.tidy(tx, { starting: true }));
    expect(left.unsure).toContainEqual({ space, action });
    await here((tx) => work.ended(tx, action, { state: 'unsure', problem: 'stopped' }));
    const [ask] = await asks();
    expect(ask!.body.problem).toBe('action_unsure');
    await answer(ask!, { do: 'accept' });
    expect((await story(id)).facts.at(-1)!.name).toBe('send_done');
  });

  it('closes the gate to what is forbidden, whatever the agent tries', async () => {
    await setup({ rights: { send: 'never' } });
    await open();
    await publish(await take(), { what: 'x' });
    const run = await take();
    const offered = await here(async (tx) => tools.list(await work.current(tx, run.id)));
    expect(offered.map((t) => t.name)).not.toContain('act_send');
    expect((await call(run, 'act_send', { to: 'a', body: 'b' })).refused).toBe(true);
    await expect(
      here(async (tx) => work.act(tx, await work.current(tx, run.id), 'send', {})),
    ).rejects.toEqual(coded('not_allowed'));
  });

  it('takes a refusal with its remark back to the agent', async () => {
    await setup();
    await open();
    await publish(await take(), { what: 'x' });
    const run = await take();
    await call(run, 'act_send', { to: 'a@b.c', body: 'Hey' });
    await publish(run, { summary: 's' });
    await answer((await asks())[0]!, { do: 'refuse', text: 'More polite' });
    const again = await take();
    expect(again.note).toMatchObject({ question: 'Refused: send', answer: 'More polite' });
    expect((await call(again, 'act_send', { to: 'a@b.c', body: 'Dear' })).text).toMatch(/person/);
    const told = await here(async (tx) =>
      tools.instructions(tx, await work.current(tx, again.id), '2027-01-01', 'French'),
    );
    expect(told).toContain('More polite');
  });

  it('asks a question, waits, and goes on with the answer', async () => {
    await setup();
    await open();
    const run = await take();
    await call(run, 'ask_person', { question: 'Which size?', options: ['S', 'L'] });
    expect(await claim()).toBeNull();
    const [ask] = await asks();
    await expect(answer(ask!, { do: 'accept' })).rejects.toEqual(coded('bad_answer'));
    await answer(ask!, { do: 'reply', text: 'L' });
    expect((await take()).note).toEqual({ question: 'Which size?', answer: 'L' });
  });

  const table = {
    kind: 'table',
    title: 'What it costs',
    columns: [
      { key: 'what', label: 'What' },
      { key: 'n', label: 'Number', kind: 'number', editable: true },
      { key: 'price', label: 'Price', kind: 'money' },
      {
        key: 'sum',
        label: 'Sum',
        kind: 'money',
        calc: { do: 'multiply', of: ['n', 'price'] },
        total: true,
      },
    ],
    rows: [{ what: 'Oak', n: 2, price: 10.5 }],
  };

  it('asks with a piece, and goes on with the version of the person', async () => {
    await setup();
    await open();
    const run = await take();
    // Described badly: nothing is asked, and the reason comes back.
    const wrong = await call(run, 'ask_person', {
      question: 'Right?',
      piece: { ...table, rows: [{ n: 'two' }] },
    });
    expect(wrong).toMatchObject({ refused: true, text: expect.stringMatching(/rows\.0\.n/) });
    const elsewhere = await call(run, 'ask_person', {
      question: 'Right?',
      piece: { kind: 'picture', file: randomUUID() },
    });
    expect(elsewhere).toMatchObject({ refused: true, text: expect.stringMatching(/picture/) });
    expect(await asks()).toEqual([]);

    await call(run, 'ask_person', { question: 'Right?', piece: table });
    const [ask] = await asks();
    const cheap = [{ row: 0, values: { what: 'Oak', n: 2, price: 1 } }];
    await expect(answer(ask!, { do: 'reply', piece: cheap })).rejects.toEqual(coded('bad_values'));
    const three = [{ row: 0, values: { what: 'Oak', n: 3, price: 10.5 } }];
    await answer(ask!, { do: 'reply', piece: three, text: 'One more' });
    const { note } = await take();
    expect(note!.answer).toMatch(/^One more\n/);
    expect(JSON.parse(note!.answer.split('\n')[1]!)).toEqual({
      their_version: {
        rows: [
          {
            what: 'Oak',
            n: 3,
            price: { amount: '10.50', currency: 'EUR' },
            sum: { amount: '31.50', currency: 'EUR' },
          },
        ],
        totals: { sum: { amount: '31.50', currency: 'EUR' } },
      },
      what_they_changed: ['line 1, Number: 2 → 3'],
    });
  });

  it('has something else done than what was asked, and says so to the agent', async () => {
    await setup();
    const id = await open();
    await publish(await take(), { what: 'x' });
    const run = await take();
    await call(run, 'act_send', { to: 'a@b.c', body: 'Hey' });
    await publish(run, { summary: 's' });
    const [ask] = await asks();
    await expect(answer(ask!, { do: 'other', other: 'burnt' })).rejects.toEqual(
      coded('bad_answer'),
    );
    await answer(ask!, { do: 'other', other: 'kept', values: { body: 'Dear' } });
    const { id: action } = (await story(id)).actions[0]!;
    expect(await here((tx) => work.begin(tx, action))).toMatchObject({ way: 'kept' });
    await here((tx) => work.ended(tx, action, { state: 'done' }));
    const names = (await story(id)).facts.map((f) => f.name);
    expect(names).toContain('send_kept');
    expect(names).not.toContain('send_done');
    await here((tx) => work.publish(tx, { case: id, name: 'message', values: {}, by: jean }));
    const told = await call(await take(), 'read_case', {});
    expect(told.text).toContain('kept by a person: not sent');
  });

  it('has a person read a result before it goes further', async () => {
    await setup({ review: true });
    const id = await open();
    await publish(await take(), { what: 'x' });
    await publish(await take(), { summary: 'draft' });
    expect((await story(id)).facts.map((f) => f.name)).not.toContain('answered');
    await answer((await asks())[0]!, { do: 'accept', values: { summary: 'final' } });
    expect((await story(id)).facts.at(-1)).toMatchObject({
      values: { summary: 'final' },
      actor: jean,
    });
  });

  it('gives an attribution to a person, or to who replaces them', async () => {
    away = { [jean.id]: 'lea' };
    await here((tx) =>
      work.saveAttribution(tx, {
        definition: {
          name: 'Measure',
          purpose: 'Go there.',
          holder: { kind: 'person', id: jean.id },
          wake: { facts: ['message'] },
          result: { fact: 'measured', fields: [text('size')] },
        },
      }),
    );
    const id = await open();
    const [ask] = await asks();
    expect(ask).toMatchObject({ kind: 'result', person: 'lea' });
    await expect(answer(ask!, { do: 'accept', values: {} })).rejects.toEqual(coded('bad_values'));
    await answer(ask!, { do: 'accept', values: { size: '2 m' } });
    expect((await story(id)).facts.at(-1)!.name).toBe('measured');
  });

  it('waits when the subscription is at its limit, without losing a try', async () => {
    await setup();
    const id = await open();
    const run = await take();
    const until = new Date(Date.now() + 3_600_000);
    await here((tx) => work.finish(tx, run.id, { how: 'limit', until }));
    expect(await claim()).toBeNull();
    expect(signals).toContainEqual({ kind: 'run.limited', case: id, owner: jean.id, until });
    const { next } = await inSystem(db, (tx) => work.tidy(tx));
    expect(next!.getTime()).toBeLessThanOrEqual(until.getTime());
    expect((await story(id)).runs[0]).toMatchObject({
      state: 'ready',
      attempts: 0,
      problem: 'limit',
    });
  });

  it('takes work back from a silent machine, and calls a person after three', async () => {
    await setup();
    await open();
    for (let i = 0; i < 3; i++) {
      const run = await take();
      await inSystem(db, (tx) =>
        tx.query(`update runs set lease_until = now() - interval '1 second' where id = $1`, [
          run.id,
        ]),
      );
      const { lost } = await inSystem(db, (tx) => work.tidy(tx));
      expect(lost).toContainEqual({ space, run: run.id });
      await here((tx) => work.lose(tx, run.id));
      await inSystem(db, (tx) =>
        tx.query('update runs set not_before = null where id = $1', [run.id]),
      );
    }
    expect((await asks())[0]!.body.problem).toBe('machine_silent');
  });

  it('ends a case with the attributions it began with', async () => {
    const need = await setup();
    const id = await open();
    await here((tx) =>
      work.saveAttribution(tx, {
        id: need.id,
        definition: { ...need.definition, purpose: 'New way' },
      }),
    );
    const run = await take();
    const now = await here((tx) => work.current(tx, run.id));
    expect(now.attribution!.purpose).toBe('Say what is asked.');
    expect((await story(id)).ownPlan).toBe(false);
    const other = await open();
    const next = await take();
    expect(next.case).toBe(other);
    expect((await here((tx) => work.current(tx, next.id))).attribution!.purpose).toBe('New way');
  });

  it('stops attributions that wake one another without end', async () => {
    await here(async (tx) => {
      const { id } = await work.saveAgent(tx, { owner: jean.id, definition: { name: 'Loop' } });
      for (const [from, to] of [
        ['ping', 'pong'],
        ['pong', 'ping'],
      ] as const)
        await work.saveAttribution(tx, {
          definition: {
            name: to,
            purpose: 'x',
            holder: { kind: 'agent', id },
            wake: { facts: [from] },
            result: { fact: to, fields: [text('n')] },
          },
        });
    });
    const { id } = await here((tx) => work.openCase(tx, { title: 'Loop', by: jean }));
    await here((tx) => work.publish(tx, { case: id, name: 'ping', values: { n: '0' }, by: jean }));
    let n = 0;
    for (; n < 20; n++) {
      const got = await claim();
      if (!got) break;
      await publish(got.run, { n: String(n + 1) });
    }
    expect(n).toBeLessThan(10);
    expect((await asks())[0]!.body.problem).toBe('going_round');
  });

  it('opens a run with its token alone, and only while it runs', async () => {
    await setup();
    await open();
    const { run, token } = (await claim())!;
    const see = (t: string) => inSystem(db, (tx) => work.byToken(tx, t));
    expect(await see(token)).toEqual({ run: run.id, space });
    await expect(see('wrong')).rejects.toEqual(coded('run_over'));
    await publish(run, { what: 'x' });
    await expect(see(token)).rejects.toEqual(coded('run_over'));
    await expect(inSpace(db, randomUUID(), (tx) => work.current(tx, run.id))).rejects.toEqual(
      coded('run_unknown'),
    );
  });

  it('gives one run to one machine, whatever the number that ask', async () => {
    await setup();
    await open();
    const got = await Promise.all([1, 2, 3, 4].map(() => claim().catch(() => null)));
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it('leaves an agent to the place and the program it is tied to', async () => {
    await setup();
    const at = (place?: string, programs?: string[]) =>
      inSystem(db, (tx) =>
        work.claim(tx, jean.id, { ...(place && { place }), ...(programs && { programs }) }),
      );
    const tie = (thinks: { place?: string; program?: string }) =>
      here(async (tx) => {
        const { owner, definition } = await work.agent(tx, reader);
        await work.saveAgent(tx, { id: reader, owner, definition: { ...definition, thinks } });
      });
    await tie({ place: 'home', program: 'one' });
    await open();
    expect(await at()).toBeNull();
    expect(await at('away', ['one'])).toBeNull();
    expect(await at('home', ['two'])).toBeNull();
    expect(await at('home', [])).toBeNull();
    expect((await at('home', ['two', 'one']))?.run.agent).toBe(reader);
    // Untied, any place takes the next one.
    await tie({});
    await open('Another');
    expect((await at('away', ['two']))?.run.agent).toBe(reader);
  });

  it('answers in a conversation, without any attribution', async () => {
    await setup();
    const talk = await here((tx) =>
      work.open(tx, { by: jean, with: [{ kind: 'agent', id: reader }] }),
    );
    await here((tx) => work.say(tx, { case: talk.id, actor: jean, text: 'Hello' }));
    await here((tx) => work.say(tx, { case: talk.id, actor: jean, text: 'Are you there?' }));
    const run = await take();
    expect(await claim()).toBeNull();
    expect((await call(run, 'publish_result', {})).refused).toBe(true);
    await here((tx) => work.finish(tx, run.id, { how: 'done', said: 'Yes.' }));
    const { messages } = await story(talk.id);
    expect(messages.map((m) => m.text)).toEqual(['Hello', 'Are you there?', 'Yes.']);
  });

  it('fills the base with its sources, and never overwrites a person', async () => {
    await setup();
    const model = randomUUID();
    await here((tx) =>
      base.write(tx, manage, {
        actor: jean,
        via: 'app',
        ops: [
          {
            kind: 'model.create',
            id: model,
            name: 'Person',
            fields: [text('title'), text('phone', false)],
          },
        ],
      }),
    );
    await open();
    const run = await take();
    const sources = { title: { how: 'said', from: 'message' } };
    const saved = JSON.parse(
      (await call(run, 'save_record', { model, values: { title: 'Anne' }, sources })).text,
    );
    const read = await here((tx) => base.get(tx, manage, saved.record));
    expect(read.sources.title).toEqual({ how: 'read', from: 'message' });
    await here((tx) =>
      base.write(tx, manage, {
        actor: jean,
        via: 'app',
        ops: [{ kind: 'record.update', record: saved.record, values: { phone: '01 02 03' } }],
      }),
    );
    await call(run, 'save_record', { record: saved.record, values: { phone: '99 99 99' } });
    await call(run, 'propose_model', {
      model,
      add: [{ kind: 'date', key: 'birthday', label: 'Birthday' }],
      rules: [
        { name: 'Born already.', hold: [{ field: 'birthday', is: 'until', value: 'today' }] },
      ],
      reason: 'They told it',
    });
    const waiting = await asks();
    expect(waiting.map((a) => a.kind)).toEqual(['change', 'change']);
    await answer(waiting[0]!, { do: 'accept' });
    await answer(waiting[1]!, { do: 'refuse' });
    expect((await here((tx) => base.get(tx, manage, saved.record))).values.phone).toBe('01 02 03');
    const [person] = await here((tx) => base.models(tx, manage));
    expect(person!.fields.map((f) => f.key)).toContain('birthday');
    // It reads the rule before writing, and is told it when it breaks it.
    expect((await call(run, 'describe_models', {})).text).toContain('Born already.');
    const early = { model, values: { title: 'Zoe', birthday: '2999-01-01' } };
    expect(await call(run, 'save_record', early)).toMatchObject({
      refused: true,
      text: expect.stringMatching(/rule_broken.*Born already.*"until".*"today"/),
    });
  });

  it('keeps one answer per result, and an agent in charge', async () => {
    const need = await setup();
    await expect(
      here((tx) => work.saveAttribution(tx, { definition: { ...need.definition, name: 'Twin' } })),
    ).rejects.toEqual(coded('fact_taken'));
    await expect(here((tx) => work.removeAgent(tx, reader))).rejects.toEqual(
      coded('agent_in_charge'),
    );
  });

  it('closes a case and everything in it', async () => {
    await setup();
    const id = await open();
    await here((tx) => work.setCase(tx, id, { state: 'closed' }));
    expect(await claim()).toBeNull();
    // A new message opens it again.
    await message(id, 'One more thing');
    expect((await story(id)).case.state).toBe('open');
    await take();
  });
});
