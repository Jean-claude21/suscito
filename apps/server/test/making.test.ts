import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('an application that leans on others, and what there is to make', () => {
  let world: World;
  let ada: Person;
  /** A company, with what one does in it. */
  const company = async (name: string) => {
    const at = `/v1/c/${(await ada.post('/v1/companies', { name })).body.id}`;
    const get = async (path: string) => (await ada.get(`${at}${path}`)).body;
    const tables = async () =>
      Object.fromEntries((await get('/models')).map((m: any) => [m.name, m])) as Record<
        string,
        any
      >;
    const write = async (...ops: object[]) => {
      const { status, body } = await ada.post(`${at}/changes`, { ops });
      expect(status, JSON.stringify(body)).toBe(200);
      return body.effects as any[];
    };
    const install = async (file: any, reused: object = {}) => {
      const { status, body } = await ada.post(`${at}/apps`, { file, reused });
      expect(status, JSON.stringify(body)).toBe(201);
      return body.id as string;
    };
    /** What is chosen beforehand on the screen: the same name. */
    const same = async (file: any) => {
      const { body } = await ada.post(`${at}/apps/look`, { file });
      return Object.fromEntries(
        body.models
          .filter((m: any) => m.guest)
          .flatMap((m: any) =>
            m.fits.filter((f: any) => f.name === m.name).map((f: any) => [m.id, f.id]),
          ),
      ) as Record<string, string>;
    };
    return {
      at,
      get,
      tables,
      install,
      same,
      ready: (key: string) => get(`/apps/ready/${key}`),
      make: async (table: string, values: object) =>
        (await write({ kind: 'record.create', model: (await tables())[table].id, values }))[0]
          .id as string,
      change: (record: string, values: object) => write({ kind: 'record.update', record, values }),
      values: async (record: string) => (await get(`/records/${record}`)).values,
      next: (record: string) => get(`/records/${record}/next`) as Promise<any[]>,
      list: async (table: string) =>
        (await ada.post(`${at}/records/list`, { model: (await tables())[table].id })).body
          .records as any[],
    };
  };
  type Company = Awaited<ReturnType<typeof company>>;
  const keys = (m: any) => m.fields.map((f: any) => f.key);
  const names = async (c: Company) => Object.keys(await c.tables()).sort();
  const OWN = ['Orders', 'Purchases', 'Stock items', 'Stock moves'];
  let alone: Company;
  let both: Company;
  let app: string;

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    alone = await company('Alone');
    both = await company('Both');
    await world.machine(ada);
    await alone.install(await alone.ready('making'));
    for (const key of ['sales', 'content-team']) await both.install(await both.ready(key));
    const file = await both.ready('making');
    const week = file.attributions.find((a: any) => a.definition.holder.kind === 'agent');
    week.definition.purpose = 'DO publish_result {"summary":"The sign has no one to follow it."}';
    app = await both.install(file, await both.same(file));
  }, 60_000);
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('1. alone, nothing of the others is made, and the rest works', async () => {
    expect(await names(alone)).toEqual(OWN);
    const { Orders } = await alone.tables();
    expect(keys(Orders)).toEqual([
      'title',
      'number',
      'step',
      'who',
      'start',
      'day',
      'what',
      'supplies',
    ]);
    const { attributions } = await alone.get('/work');
    expect(attributions.map((a: any) => a.definition.name).sort()).toEqual([
      'Look at the week',
      'Propose a purchase',
      'Stop proposing',
    ]);
    expect((await alone.get('/views')).some((v: any) => v.lost)).toBe(false);
  });

  test('2 and 3. beside the others, it links to them; one may refuse one of them', async () => {
    const t = await both.tables();
    expect(Object.keys(t)).toHaveLength(OWN.length + 10);
    const to = (key: string) => t['Orders'].fields.find((f: any) => f.key === key).model;
    expect([to('client'), to('quote')]).toEqual([t['Clients'].id, t['Quotes'].id]);

    const some = await company('Some');
    await some.install(await some.ready('sales'));
    const file = await some.ready('making');
    const chosen = await some.same(file);
    expect(Object.keys(chosen)).toHaveLength(2);
    const quotes = file.models.find((m: any) => m.name === 'Quotes').id;
    await some.install(file, { [quotes]: chosen[quotes]! });
    const { Orders } = await some.tables();
    expect(keys(Orders)).toContain('quote');
    expect(keys(Orders)).not.toContain('client');
    const { body } = await ada.post(`${some.at}/apps/look`, {
      file,
      reused: { [quotes]: Orders.id },
    });
    expect(body.error.code).toBe('model_unfit');
  });

  test('4. a file that speaks for a table of another is refused', async () => {
    const file = await alone.ready('making');
    const guest = file.models.find((m: any) => m.guest).id;
    const page = { ...file.pages.at(-1), id: file.models[0].id, model: guest };
    for (const more of [
      { pages: [...file.pages, page] },
      { tasks: [{ ...file.tasks[0], model: guest }] },
      { views: file.views.map((v: any) => ({ ...v, view: { ...v.view, model: guest } })) },
    ]) {
      const { status, body } = await ada.post(`${alone.at}/apps/look`, {
        file: { ...file, ...more },
      });
      expect([status, body.error?.code]).toEqual([422, 'app_broken']);
    }
  });

  test('7. what there is, what is reserved, left and expected are right each time', async () => {
    const item = await alone.make('Stock items', { title: 'Vinyl', unit: 'm', min: 0 });
    const is = async (stock: number, reserved: number, free: number, expected: number) =>
      expect(await alone.values(item)).toMatchObject({ stock, reserved, free, expected });
    const move = (way: string, quantity: number) =>
      alone.make('Stock moves', { title: 'Count', article: item, way, quantity });
    await is(0, 0, 0, 0);
    await move('In', 50);
    await move('Out', 5);
    await is(45, 0, 45, 0);
    const bought = await alone.make('Purchases', {
      title: 'Vinyl',
      article: item,
      quantity: 10,
      step: 'Ordered',
    });
    await is(45, 0, 45, 10);
    await alone.change(bought, { step: 'Received' });
    await is(55, 0, 55, 0);
    const order = await alone.make('Orders', {
      title: 'Sign',
      supplies: [
        { article: item, quantity: 12 },
        { article: item, quantity: 3 },
      ],
    });
    await is(55, 15, 40, 0);
    await alone.change(order, { step: 'Planned' });
    await is(55, 15, 40, 0);
    await alone.change(order, { step: 'Delivered' });
    await is(40, 0, 40, 0);
    // What it used no longer changes.
    const { body } = await ada.post(`${alone.at}/changes`, {
      ops: [{ kind: 'record.update', record: order, values: { supplies: [] } }],
    });
    expect(body.error.code).toBe('record_frozen');
    const other = await alone.make('Orders', {
      title: 'Van',
      supplies: [{ article: item, quantity: 30 }],
    });
    await is(40, 30, 10, 0);
    await alone.change(other, { step: 'Cancelled' });
    await is(40, 0, 40, 0);
  });

  test('8 and 9. under the least to keep, one purchase of what is missing; no means no', async () => {
    const item = await alone.make('Stock items', { title: 'Ink', min: 10, supplier: 'Hue' });
    const buys = async () =>
      (await alone.list('Purchases'))
        .filter((b) => b.values.article === item)
        .map((b) => ({ id: b.id, ...b.values }))
        .sort((a, b) => b.quantity - a.quantity);
    const [first, ...more] = await buys();
    expect(more).toEqual([]);
    expect(first).toMatchObject({
      title: 'Ink',
      quantity: 10,
      step: 'To order',
      supplier: 'Hue',
    });
    // Only six came: the rest is proposed.
    await alone.change(first!.id, { quantity: 6, step: 'Received' });
    const [, rest, ...none] = await buys();
    expect(none).toEqual([]);
    expect(rest).toMatchObject({ quantity: 4, step: 'To order' });
    await alone.change(rest!.id, { step: 'Cancelled' });
    expect(await buys()).toHaveLength(2);
    expect(await alone.values(item)).toMatchObject({ when: 'Propose nothing', missing: 4 });
    await alone.change(item, { when: 'Propose a purchase' });
    expect((await buys()).map((b) => [b.quantity, b.step]).sort()).toEqual([
      [4, 'Cancelled'],
      [4, 'To order'],
      [6, 'Received'],
    ]);
  });

  test('10. an accepted quote makes its order, once, and its invoice too', async () => {
    const client = await both.make('Clients', { title: 'Zoe Ltd' });
    const quote = await both.make('Quotes', {
      title: 'New sign',
      client,
      step: 'Draft',
      lines: [
        { what: 'Sign', quantity: 1, price: { amount: '100.00', currency: 'EUR' }, rate: 20 },
      ],
    });
    await both.change(quote, { step: 'Sent' });
    expect(await both.list('Orders')).toEqual([]);
    await both.change(quote, { step: 'Accepted' });
    const orders = await both.list('Orders');
    expect(orders.map((o) => o.values)).toMatchObject([
      { title: 'New sign', client, quote, step: 'To plan' },
    ]);
    expect(await both.list('Invoices')).toHaveLength(1);
  });

  test('11. a delivered order proposes a content: a person says yes or no', async () => {
    const deliver = async (title: string, says: 'accept' | 'refuse') => {
      const order = await both.make('Orders', { title });
      await both.change(order, { step: 'Delivered' });
      const ask = (await both.next(order)).find((n) => n.request);
      expect(ask).toMatchObject({ name: 'Propose a content that shows it', person: ada.id });
      expect((await both.list('Contents')).filter((c) => c.values.title === title)).toEqual([]);
      const { status } = await ada.post(`${both.at}/requests/${ask.request}`, {
        do: says,
        ...(says === 'refuse' && { note: 'Not this one' }),
      });
      expect(status).toBe(204);
      return (await both.list('Contents')).filter((c) => c.values.title === title);
    };
    expect(await deliver('Shy', 'refuse')).toEqual([]);
    expect((await deliver('Proud', 'accept')).map((c) => c.values.state)).toEqual(['Idea']);
  });

  test('12. on Monday the agent says what may not be ready', async () => {
    const { attributions } = await both.get('/work');
    const week = attributions.find((a: any) => a.definition.name === 'Look at the week');
    expect(week.definition.wake.start).toMatchObject({ on: 'time', days: [1], hour: 8 });
    const { status, body } = await ada.post(`${both.at}/attributions/${week.id}/start`, {});
    expect(status, JSON.stringify(body)).toBeLessThan(300);
    const said = await until(async () =>
      JSON.stringify(await both.get('/work')).includes('no one to follow it') ? true : false,
    );
    expect(said).toBe(true);
  });

  test('6. taken elsewhere, it takes nothing of the others, and links again', async () => {
    const { status, body } = await ada.post(`${both.at}/apps/pack`, {
      name: 'Production',
      app,
    });
    expect(status, JSON.stringify(body)).toBe(200);
    const guests = body.file.models.filter((m: any) => m.guest).map((m: any) => m.name);
    expect(guests.sort()).toEqual(['Clients', 'Contents', 'Quotes']);
    expect(body.file.models).toHaveLength(OWN.length + 3);
    expect(body.file.papers ?? []).toEqual([]);
    const made = body.file.attributions.map((a: any) => a.definition.name).sort();
    expect(made).toEqual([
      'Create the order',
      'Look at the week',
      'Propose a content that shows it',
      'Propose a purchase',
      'Stop proposing',
    ]);
    const bare = await company('Bare');
    await bare.install(body.file);
    expect(await names(bare)).toEqual(OWN);
    const there = await company('There');
    await there.install(await there.ready('sales'));
    const twin = await there.install(body.file, await there.same(body.file));
    const { Orders, Clients } = await there.tables();
    expect(Orders.fields.find((f: any) => f.key === 'client').model).toBe(Clients.id);
    // 5. Nothing was written in it: all of it goes, and nothing of the other.
    const { status: gone } = await ada.delete(`${there.at}/apps/${twin}`);
    expect(gone).toBe(200);
    const sales = [
      'Catalogue',
      'Clients',
      'Contacts',
      'Credit notes',
      'Deals',
      'Invoices',
      'Payments',
      'Quotes',
    ];
    expect(await names(there)).toEqual(sales);
  });

  test('5. removed, what one wrote stays, and the others are whole', async () => {
    const before = await names(both);
    expect(before).toHaveLength(14);
    const { status, body } = await ada.delete(`${both.at}/apps/${app}`);
    expect(status, JSON.stringify(body)).toBeLessThan(300);
    expect(await names(both)).toEqual(before);
    const { attributions } = await both.get('/work');
    const left = attributions.map((a: any) => a.definition.name);
    expect(left).not.toContain('Create the order');
    expect(left).toContain('Propose ideas');
  });
});
