import { READY_BLOCKS } from '@kete/base/blocks';
import { testDatabaseUrl } from '@kete/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, todayThere, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('rich records', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let at: string;
  const customers = randomUUID();
  const items = randomUUID();
  const quotes = randomUUID();
  let aubry: string;
  let table: string;
  const euro = (amount: string) => ({ amount, currency: 'EUR' });
  const write = (who: Person, ...ops: object[]) => who.post(`${at}/changes`, { ops });
  const create = async (model: string, values: object, who = ada) => {
    const { status, body } = await write(who, { kind: 'record.create', model, values });
    expect([status, body.error]).toEqual([200, undefined]);
    return body.effects[0].id as string;
  };
  const values = async (id: string, who = ada) =>
    (await who.get(`${at}/records/${id}`)).body.values;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const agent = async (name: string, access: object) =>
    (await ada.post(`${at}/agents`, { definition: { name, access } })).body.id as string;
  /** Asks an agent for one tool, in a talk of two, and gives its answer. */
  const asks = async (id: string, tool: string, input: object, files: string[] = []) => {
    const talk = await ada.post(`${at}/talks`, {
      with: [{ kind: 'agent', id }],
      text: `USE ${tool} ${JSON.stringify(input)}`,
      files,
    });
    const story = await until(async () => {
      const { body } = await ada.get(`${at}/cases/${talk.body.id}`);
      return body.messages?.length === 2 && body;
    }).catch(async (e: unknown) => {
      const { body } = await ada.get(`${at}/cases/${talk.body.id}`);
      throw new Error(JSON.stringify([body, world.journal.slice(-9)]).slice(0, 4000), { cause: e });
    });
    return story.messages[1].text as string;
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all([
      world.person('ada'),
      world.person('bob'),
      world.person('eve'),
    ]);
    at = `/v1/c/${(await ada.post('/v1/companies', { name: 'Home' })).body.id}`;
    await world.join(at, ada, bob, 'member');
    const title = { kind: 'text', key: 'title', label: 'Name' };
    const made = await write(
      ada,
      {
        kind: 'model.create',
        id: customers,
        name: 'Customers',
        fields: [title, { kind: 'text', key: 'address', label: 'Address' }],
      },
      {
        kind: 'model.create',
        id: items,
        name: 'Items',
        fields: [title, { kind: 'money', key: 'price', label: 'Price', currency: 'EUR' }],
      },
      {
        kind: 'model.create',
        id: quotes,
        name: 'Quotes',
        fields: [
          title,
          { kind: 'serial', key: 'number', label: 'Number', prefix: 'QUO', yearly: true },
          { kind: 'link', key: 'customer', label: 'Customer', model: customers },
          {
            kind: 'text',
            key: 'address',
            label: 'Address',
            start: { by: 'customer', read: 'address' },
          },
          {
            kind: 'choice',
            key: 'step',
            label: 'Step',
            options: ['Draft', 'Accepted'],
            step: true,
            start: { value: 'Draft' },
          },
          {
            kind: 'lines',
            key: 'lines',
            label: 'Lines',
            columns: [
              { kind: 'link', key: 'item', label: 'Item', model: items },
              { kind: 'number', key: 'quantity', label: 'Quantity', required: true },
              {
                kind: 'money',
                key: 'price',
                label: 'Price',
                currency: 'EUR',
                start: { by: 'item', read: 'price' },
              },
              {
                kind: 'money',
                key: 'amount',
                label: 'Amount',
                currency: 'EUR',
                calc: { do: 'multiply', of: ['quantity', 'price'] },
                total: true,
              },
            ],
          },
          {
            kind: 'money',
            key: 'total',
            label: 'Total',
            currency: 'EUR',
            calc: { sum: 'lines', of: 'amount' },
          },
          { kind: 'text', key: 'note', label: 'Note' },
        ],
        freeze: { field: 'step', at: ['Accepted'], open: ['note'] },
      },
    );
    expect(made.body.error).toBeUndefined();
    aubry = await create(customers, { title: 'Aubry', address: '1 rue du Port' });
    table = await create(items, { title: 'Table', price: euro('100.10') });
    await world.machine(ada);
  }, 60_000);
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('1, 2 and 3. lines, totals, numbers and what the links bring, through the door', async () => {
    const [one, two] = await Promise.all([
      create(quotes, {
        title: 'A',
        customer: aubry,
        lines: [
          { item: table, quantity: 3 },
          { quantity: 0.5, price: euro('19.99') },
        ],
      }),
      create(quotes, { title: 'B' }),
    ]);
    const a = await values(one);
    expect(a.address).toBe('1 rue du Port');
    expect(a.lines.map((l: any) => l.amount.amount)).toEqual(['300.30', '10.00']);
    expect(a.total).toEqual(euro('310.30'));
    const year = todayThere().slice(0, 4);
    expect([a.number, (await values(two)).number].sort()).toEqual([
      `QUO-${year}-0001`,
      `QUO-${year}-0002`,
    ]);
    const forced = await write(ada, {
      kind: 'record.update',
      record: one,
      values: { total: euro('1.00') },
    });
    expect(forced.status).toBe(422);
    const csv = (await ada.post(`${at}/export/${quotes}`, {})).body.csv as string;
    expect(csv).toContain('Table');
  });

  test('5. an accepted quote is closed to a person and to an agent, but for its step', async () => {
    const id = await create(quotes, { title: 'Closed', step: 'Accepted' });
    const change = (v: object) => write(bob, { kind: 'record.update', record: id, values: v });
    expect(code(await change({ title: 'Other' }))).toEqual([409, 'record_frozen']);
    expect(code(await write(bob, { kind: 'record.delete', record: id }))).toEqual([
      409,
      'record_frozen',
    ]);
    expect((await change({ note: 'Called' })).status).toBe(200);
    const max = await agent('Max', { level: 'write' });
    expect(
      await asks(max, 'save_record', { record: id, values: { title: 'Mine' }, reason: 'x' }),
    ).toMatch(/frozen|settled|no longer/i);
    // Opened again by a person only: what the agent asks waits for one.
    expect(
      await asks(max, 'save_record', { record: id, values: { step: 'Draft' }, reason: 'x' }),
    ).toMatch(/person|wait|proposed/i);
    expect((await values(id)).step).toBe('Accepted');
    const { body: waiting } = await ada.get(`${at}/requests`);
    const [one] = waiting.requests ?? waiting;
    expect((await ada.post(`${at}/requests/${one.id}`, { do: 'accept' })).status).toBe(204);
    expect((await values(id)).step).toBe('Draft');
    expect((await change({ title: 'Other' })).status).toBe(200);
  }, 30_000);

  test('6. files joined to a record: found among all, joined and read by an agent, kept once frozen', async () => {
    const id = await create(quotes, { title: 'With files' });
    const join = (who: Person, name: string, record = id) =>
      fetch(`${world.url}${at}/files?name=${name}&on=joined:${record}`, {
        method: 'POST',
        headers: { cookie: who.jar, 'content-type': 'application/octet-stream' },
        body: `words of ${name}`,
      }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
    const [order] = await Promise.all([join(bob, 'order.txt'), join(bob, 'plan.txt')]);
    expect(order.status).toBe(201);
    expect((await join(eve, 'x.txt')).status).toBe(404);
    expect((await join(ada, 'x.txt', randomUUID())).status).toBe(404);
    const on = async () => (await ada.get(`${at}/files?on=joined:${id}`)).body;
    expect((await on()).map((f: any) => f.name).sort()).toEqual(['order.txt', 'plan.txt']);
    const all = (await ada.get(`${at}/files`)).body;
    const listed = (all.files ?? all).find((f: any) => f.id === order.body.id);
    expect(listed.record).toEqual({ id, title: 'With files', model: quotes });

    const lea = await agent('Lea', { level: 'write' });
    expect(await asks(lea, 'read_record', { record: id })).toContain('order.txt');
    expect(await asks(lea, 'read_file', { file: order.body.id })).toBe('words of order.txt');
    const { body: given } = await ada.send(at, 'signed.txt', 'signed');
    await asks(lea, 'join_file', { file: given.id, record: id }, [given.id]);
    expect((await on()).map((f: any) => f.name)).toContain('signed.txt');
    // Who may not see the quotes reads none of their files.
    const zoe = await agent('Zoe', { level: 'read', models: { [quotes]: { see: false } } });
    expect(await asks(zoe, 'read_file', { file: order.body.id })).toContain('no such file');

    await write(ada, { kind: 'record.update', record: id, values: { step: 'Accepted' } });
    const drop = () => ada.delete(`${at}/files/${order.body.id}?on=joined:${id}`);
    expect(code(await drop())).toEqual([409, 'record_frozen']);
    expect((await join(bob, 'late.txt')).status).toBe(201);
    await write(ada, { kind: 'record.update', record: id, values: { step: 'Draft' } });
    expect((await drop()).status).toBe(204);
  }, 40_000);

  test('7. a customer tells its quotes, and an item the quotes whose lines name it', async () => {
    const mine = await create(customers, { title: 'Diallo' });
    const [none] = (await ada.get(`${at}/records/${mine}/linked`)).body;
    expect(none).toMatchObject({ model: quotes, key: 'customer', count: 0 });
    const id = await create(quotes, { title: 'Of Diallo', customer: mine });
    const [some] = (await ada.get(`${at}/records/${mine}/linked`)).body;
    expect(some).toMatchObject({ count: 1, records: [{ id, title: 'Of Diallo' }] });
    const lines = (await ada.get(`${at}/records/${table}/linked`)).body;
    expect(lines[0]).toMatchObject({ model: quotes, key: 'lines', column: 'item', count: 1 });
  });

  test('8. a talk on a record: who is named comes with it before their eyes, others learn nothing', async () => {
    const id = await create(quotes, { title: 'Discussed', customer: aubry });
    const tom = await agent('Tom', { level: 'read' });
    await agent('Una', { level: 'read', models: { [quotes]: { see: false } } });
    expect((await ada.get(`${at}/records/${id}/talk`)).body).toEqual({ talk: null });
    const { body: talk, status } = await ada.post(`${at}/talks`, {
      record: id,
      text: '@Una what do you see?',
    });
    expect(status).toBe(201);
    expect((await bob.get(`${at}/records/${id}/talk`)).body).toEqual({ talk: talk.id });
    // Said by another at the same time: the same talk.
    const again = await bob.post(`${at}/talks`, {
      record: id,
      text: `@Tom USE read_case {}`,
    });
    expect(again.body.id).toBe(talk.id);
    const story = await until(async () => {
      const { body } = await ada.get(`${at}/cases/${talk.id}`);
      return body.messages.length === 3 && body;
    });
    expect(story.messages[2].actor.id).toBe(tom);
    expect(story.messages[2].text).toContain('1 rue du Port');
    expect(story.runs.map((r: any) => r.agent)).toEqual([tom]);
    expect(story.case.title).toBe('Discussed');
    expect(code(await eve.get(`${at}/records/${id}/talk`))[0]).toBe(404);
  }, 30_000);

  test('9. an agent places ready sections, the company keeps its own and places it elsewhere', async () => {
    const boss = await agent('Boss', { level: 'write' });
    const known = JSON.parse(await asks(boss, 'list_blocks', {}));
    expect(known.map((b: any) => b.id)).toEqual(READY_BLOCKS('en').map((b) => b.id));
    const told = await asks(boss, 'propose_model', {
      name: 'Devis',
      blocks: ['number', 'follow_up', 'lines', 'payment'],
      language: 'fr',
      currency: 'XOF',
      add: [{ key: 'step', options: ['Brouillon', 'Accepté'] }],
      settled: { field: 'step', at: ['Accepté'] },
      reason: 'To quote.',
    });
    expect(told).toMatch(/person/);
    const asked = await until(async () => {
      const { body } = await ada.get(`${at}/requests`);
      const found = (body.requests ?? body).find?.(
        (r: any) => r.kind === 'change' && JSON.stringify(r).includes('Devis'),
      );
      const models = (await ada.get(`${at}/models`)).body;
      return found ?? models.find((m: any) => m.name === 'Devis');
    });
    if (asked.kind === 'change')
      expect((await ada.post(`${at}/requests/${asked.id}`, { do: 'accept' })).status).toBe(204);
    const devis = (await ada.get(`${at}/models`)).body.find((m: any) => m.name === 'Devis');
    expect(devis.freeze.at).toEqual(['Accepté']);
    expect(devis.fields[0].label).toBe('Nom');
    const id = await create(devis.id, {
      title: 'Terrasse',
      lines: [{ item: 'Bois', quantity: 2, price: { amount: '1500', currency: 'XOF' } }],
      tax_rate: 18,
      paid: { amount: '540', currency: 'XOF' },
    });
    const made = await values(id);
    expect([made.total.amount, made.left.amount].map(Number)).toEqual([3540, 3000]);

    const section = devis.fields.filter((f: any) => f.section === devis.fields.at(-1).section);
    const strip = section.map(({ section: _s, archived: _a, ...f }: any) => f);
    const kept = await ada.post(`${at}/blocks`, {
      name: 'Ours',
      about: '',
      fields: strip,
      rules: [],
    });
    expect([kept.status, kept.body.error]).toEqual([201, undefined]);
    expect(code(await bob.post(`${at}/blocks`, { name: 'B', fields: strip, rules: [] }))[0]).toBe(
      403,
    );
    expect((await bob.get(`${at}/blocks`)).body.map((b: any) => b.name)).toEqual(['Ours']);
    expect((await ada.delete(`${at}/blocks/${kept.body.id}`)).status).toBe(204);
  }, 30_000);

  test('10. what is hidden from an agent is not told by the lines, the links or the talk', async () => {
    const id = await create(quotes, { title: 'Secret', customer: aubry, address: 'hidden street' });
    const ivy = await agent('Ivy', {
      level: 'read',
      models: { [quotes]: { hidden: ['address', 'customer'] } },
    });
    expect(await asks(ivy, 'read_record', { record: id })).not.toMatch(/hidden street|rue du Port/);
    const models = await asks(ivy, 'describe_models', {});
    expect(models).not.toContain('"address","label":"Address","start"');
  }, 30_000);

  test('11. taken to another company: lines, calculations, numbers and the freezing still work', async () => {
    const { body: packed, status } = await ada.post(`${at}/apps/pack`, {
      name: 'Quoting',
      models: [customers, items, quotes],
    });
    expect(status).toBe(200);
    expect(JSON.stringify(packed)).not.toContain('Aubry');
    const there = `/v1/c/${(await eve.post('/v1/companies', { name: 'There' })).body.id}`;
    const put = await eve.post(`${there}/apps`, { file: packed.file });
    expect([put.status, put.body.error]).toEqual([201, undefined]);
    const models = (await eve.get(`${there}/models`)).body;
    const of = (name: string) => models.find((m: any) => m.name === name).id as string;
    const add = async (model: string, v: object) =>
      (
        await eve.post(`${there}/changes`, {
          ops: [{ kind: 'record.create', model, values: v }],
        })
      ).body.effects[0].id as string;
    const chair = await add(of('Items'), { title: 'Chair', price: euro('12.50') });
    const quote = await add(of('Quotes'), {
      title: 'One',
      step: 'Accepted',
      lines: [{ item: chair, quantity: 4 }],
    });
    const { body } = await eve.get(`${there}/records/${quote}`);
    expect(body.values.total).toEqual(euro('50.00'));
    expect(body.values.number).toMatch(/-0001$/);
    const late = await eve.post(`${there}/changes`, {
      ops: [{ kind: 'record.update', record: quote, values: { title: 'Two' } }],
    });
    expect(code(late)).toEqual([409, 'record_frozen']);
  }, 30_000);
});
