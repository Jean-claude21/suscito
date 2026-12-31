import { textOf } from '@kete/files';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, todayThere, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('from a deal to a paid invoice', () => {
  let world: World;
  let ada: Person;
  let at: string;
  let of: Record<string, string>;
  let client: string;
  const day = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const write = async (...ops: object[]) => {
    const { status, body } = await ada.post(`${at}/changes`, { ops });
    expect(status, JSON.stringify(body)).toBe(200);
    return body as { id: string; effects: any[] };
  };
  const make = async (table: string, values: object) =>
    (await write({ kind: 'record.create', model: of[table], values })).effects[0].id as string;
  const change = (record: string, values: object) =>
    write({ kind: 'record.update', record, values });
  const list = async (table: string, field?: string, value?: string) =>
    ((await ada.post(`${at}/records/list`, { model: of[table] })).body.records as any[]).filter(
      (r) => !field || r.values[field] === value,
    );
  const one = async (id: string) => (await ada.get(`${at}/records/${id}`)).body;
  const next = async (id: string) => (await ada.get(`${at}/records/${id}/next`)).body as any[];
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const pay = (invoice: string, amount: string) =>
    make('Payments', { title: `Paid ${amount}`, invoice, amount: eur(amount) });
  const pdf = async (record: string, model: string) => {
    const answer = await fetch(`${world.url}${at}/records/${record}/paper.pdf`, {
      headers: { cookie: ada.jar },
    });
    expect(answer.status, model).toBe(200);
    const bytes = new Uint8Array(await answer.arrayBuffer());
    return ((await textOf('application/pdf', bytes)) ?? '').replace(/\s+/g, ' ');
  };
  const lines = [
    { what: 'Drawing', quantity: 3, price: eur('100.00'), rate: 20 },
    { what: 'Print', quantity: 7, price: eur('9.99'), rate: 5.5 },
  ];
  /** A deal brought to its quote. */
  const quoted = async (title: string, values: object) => {
    const deal = await make('Deals', { title, client });
    await change(deal, { step: 'Proposal' });
    const [quote] = await list('Quotes', 'deal', deal);
    expect(quote.values).toMatchObject({ title, client, step: 'Draft', until: day(30) });
    await change(quote.id, values);
    await change(quote.id, { step: 'Sent' });
    return { deal, quote: quote.id as string };
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    at = `/v1/c/${(await ada.post('/v1/companies', { name: 'Studio' })).body.id}`;
    await world.machine(ada);
    const { body: file } = await ada.get(`${at}/apps/ready/sales`);
    // What the agent of the trials does is said in what it is asked.
    const remind = file.attributions.find((a: any) => a.definition.holder.kind === 'agent');
    remind.definition.purpose = [
      'DO make_document {"record":"RECORD"}',
      'DO act_send_message {"to":"zoe@example.org","subject":"Invoice","text":"The invoice waits.","files":["FILE"]}',
      'DO publish_result {"text":"Asked."}',
    ].join('\n');
    const { status, body } = await ada.post(`${at}/apps`, { file });
    expect(status, JSON.stringify(body)).toBe(201);
    of = Object.fromEntries((await ada.get(`${at}/models`)).body.map((m: any) => [m.name, m.id]));
    client = await make('Clients', { title: 'Zoe Ltd', email: 'zoe@example.org' });
  }, 60_000);
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('11 and 14. accepted, invoiced in two parts, paid in two times', async () => {
    const { deal, quote } = await quoted('New sign', {
      lines,
      parts: [
        { label: 'Deposit', percent: 30 },
        { label: 'Balance', percent: 70 },
      ],
    });
    const offer = await one(quote);
    // 300 + 69.93, then 60 + 3.85.
    expect(offer.values).toMatchObject({
      net: eur('369.93'),
      tax: eur('63.85'),
      total: eur('433.78'),
      percent: 100,
    });
    expect(
      offer.values.parts.map((p: any) => [p.net.amount, p.tax.amount, p.gross.amount]),
    ).toEqual([
      ['110.98', '19.16', '130.14'],
      ['258.95', '44.69', '303.64'],
    ]);
    expect(offer.values.number).toMatch(/^DEV-\d{4}-0001$/);
    // Sent: it is what was sent.
    const late = await ada.post(`${at}/changes`, {
      ops: [{ kind: 'record.update', record: quote, values: { title: 'Other' } }],
    });
    expect(late.body.error.code).toBe('record_frozen');
    const said = await pdf(quote, 'quote');
    for (const part of ['Quote', 'Zoe Ltd', 'Drawing', '€369.93', '€433.78', 'Deposit', 'Agreed'])
      expect(said).toContain(part);

    await change(quote, { step: 'Accepted' });
    expect((await one(deal)).values).toMatchObject({ step: 'Won', worth: eur('369.93') });
    const invoices = (await list('Invoices', 'quote', quote)).sort((a, b) =>
      a.values.total.amount.localeCompare(b.values.total.amount),
    );
    expect(invoices.map((i) => [i.values.part, i.values.total.amount, i.values.step])).toEqual([
      ['Deposit', '130.14', 'To send'],
      ['Balance', '303.64', 'To send'],
    ]);
    // No number before it leaves, and nothing owed.
    expect(invoices[0].values.number).toBeUndefined();
    expect(invoices[0].values.sent_on).toBeUndefined();
    expect((await one(client)).values.owes).toEqual(eur('0.00'));
    const [deposit, balance] = invoices.map((i) => i.id as string) as [string, string];
    await change(balance, { step: 'Sent' });
    await change(deposit, { step: 'Sent' });
    const numbers = [(await one(balance)).values.number, (await one(deposit)).values.number];
    // The day it leaves is its date, on the document too.
    const today = todayThere();
    expect((await one(balance)).values.sent_on).toBe(today);
    expect((await one(quote)).values.sent_on).toBe(today);
    expect(numbers.map((n) => n.slice(-4))).toEqual(['0001', '0002']);
    expect((await one(client)).values.owes).toEqual(eur('433.78'));

    // Each rate has its share of the part, to the last cent.
    const rates = async (id: string) =>
      (await one(id)).values.by_rate.map((l: any) => [l.rate, l.net.amount, l.tax.amount]);
    expect(await rates(quote)).toEqual([
      [20, '300.00', '60.00'],
      [5.5, '69.93', '3.85'],
    ]);
    expect(await rates(deposit)).toEqual([
      [20, '90.00', '18.00'],
      [5.5, '20.98', '1.16'],
    ]);
    await pay(deposit, '130.14');
    expect((await one(deposit)).values).toMatchObject({ step: 'Paid', left: eur('0.00') });
    const first = await pay(balance, '100.00');
    expect((await one(balance)).values).toMatchObject({ step: 'Sent', left: eur('203.64') });
    const bill = await pdf(balance, 'invoice');
    // It was numbered first: nothing came before it. The other recalls it.
    expect(bill).not.toContain('Already invoiced');
    const after = await pdf(deposit, 'invoice');
    for (const part of ['Already invoiced', numbers[0], '€303.64']) expect(after).toContain(part);
    const long = new Date().toLocaleDateString('en-US', {
      dateStyle: 'long',
      timeZone: 'Europe/Paris',
    });
    for (const part of ['Invoice', numbers[0], long, 'Balance', '€303.64', '€100.00', '€203.64'])
      expect(bill).toContain(part);
    await pay(balance, '203.64');
    expect((await one(balance)).values).toMatchObject({ step: 'Paid', left: eur('0.00') });
    expect((await one(client)).values.owes).toEqual(eur('0.00'));
    // A payment that was a mistake: it is owed again, and says so.
    await write({ kind: 'record.delete', record: first });
    expect((await one(balance)).values).toMatchObject({ step: 'Sent', left: eur('100.00') });
    expect((await one(client)).values.owes).toEqual(eur('100.00'));
    await pay(balance, '100.00');
    expect((await one(balance)).values.step).toBe('Paid');
  });

  test('an invoice that left is compensated: whole when it is cancelled, or in part', async () => {
    const { quote } = await quoted('Shop front', { lines });
    await change(quote, { step: 'Accepted' });
    const [bill] = await list('Invoices', 'quote', quote);
    // Cancelled before it left: it has no number, and nothing to compensate.
    await change(bill.id, { step: 'Cancelled' });
    expect(await list('Credit notes')).toEqual([]);
    await change(bill.id, { step: 'To send' });
    await change(bill.id, { step: 'Sent' });
    const { number, sent_on } = (await one(bill.id)).values;

    const part = await make('Credit notes', {
      title: 'Two prints were torn',
      invoice: bill.id,
      why: 'Torn on the way',
      lines: [{ what: 'Print', quantity: 2, price: eur('9.99'), rate: 5.5 }],
    });
    expect((await one(part)).values).toMatchObject({ client, total: eur('21.08') });
    expect((await one(bill.id)).values.left).toEqual(eur('433.78'));
    await change(part, { step: 'Sent' });
    expect((await one(part)).values.number).toMatch(/^AVO-\d{4}-0001$/);
    expect((await one(bill.id)).values).toMatchObject({
      credited: eur('21.08'),
      left: eur('412.70'),
    });
    const refused = await ada.post(`${at}/changes`, {
      ops: [{ kind: 'record.update', record: part, values: { why: 'Other' } }],
    });
    expect(refused.body.error.code).toBe('record_frozen');
    const paper = await pdf(part, 'credit');
    for (const said of ['Credit note', 'AVO-', 'Torn on the way', '€21.08', 'Invoice corrected'])
      expect(paper).toContain(said);

    await change(bill.id, { step: 'Cancelled' });
    expect((await one(bill.id)).values).toMatchObject({ number, sent_on });
    const whole = (await list('Credit notes', 'invoice', bill.id)).find((r) => r.id !== part);
    expect(whole.values).toMatchObject({ step: 'To send', client, total: eur('433.78') });
    expect(whole.values.number).toBeUndefined();
  });

  test('11. without parts, a single invoice; parts that do not make the whole are refused', async () => {
    const { quote } = await quoted('One poster', { lines: lines.slice(1) });
    await change(quote, { step: 'Accepted' });
    const [only, ...more] = await list('Invoices', 'quote', quote);
    expect(more).toEqual([]);
    expect(only.values).toMatchObject({ total: eur('73.78'), left: eur('73.78') });
    expect(only.values.part).toBeUndefined();
    const { body } = await ada.post(`${at}/changes`, {
      ops: [
        {
          kind: 'record.create',
          model: of['Quotes'],
          values: {
            title: 'Half',
            client,
            step: 'Sent',
            lines,
            parts: [{ label: 'Half', percent: 50 }],
          },
        },
      ],
    });
    expect(JSON.stringify(body.error)).toContain('Together, the parts make 100%');
  });

  test('12. refused: the reason is asked, and the deal is lost with it', async () => {
    const { deal, quote } = await quoted('Van', { lines });
    await change(quote, { step: 'Refused' });
    const ask = (await next(quote)).find((n) => n.request);
    expect(ask).toMatchObject({ name: 'Say why it was refused', person: ada.id });
    expect((await one(deal)).values.step).toBe('Proposal');
    await ada.post(`${at}/requests/${ask.request}`, {
      do: 'accept',
      values: { reason: 'Too late for the fair' },
    });
    expect((await one(deal)).values).toMatchObject({
      step: 'Lost',
      reason: 'Too late for the fair',
    });
    expect(await list('Invoices', 'quote', quote)).toEqual([]);
  });

  test('13. three days late: a reminder waits, leaves with the invoice once accepted, and is noted then', async () => {
    const make1 = async (title: string) => {
      const id = await make('Invoices', { title, client, lines, due: day(5) });
      await change(id, { step: 'Sent' });
      const [waits] = (await next(id)).filter((n) => n.state === 'waiting');
      expect(new Date(waits.at).toISOString().slice(0, 10)).toBe(day(8));
      return { id, waits };
    };
    const kept = await make1('Slow');
    const quick = await make1('Quick');
    await pay(quick.id, '433.78');
    expect((await next(quick.id)).filter((n) => n.state === 'waiting')).toEqual([]);

    await ada.post(`${at}/cases/${kept.waits.case}/returns/${kept.waits.run}`, { when: 'now' });
    const ask = await until(async () => (await next(kept.id)).find((n) => n.request));
    expect((await one(kept.id)).values.reminder).toBeUndefined();
    const { status } = await ada.post(`${at}/requests/${ask.request}`, { do: 'accept' });
    expect(status).toBe(204);
    await until(async () => (await one(kept.id)).values.reminded);
    const mail = world.sent.at(-1)!;
    expect(mail).toMatchObject({ to: 'zoe@example.org', fromName: 'Studio' });
    expect(await textOf('application/pdf', mail.files![0]!.bytes)).toContain('Slow');
    // One word was enough.
    expect((await next(kept.id)).filter((n) => n.request)).toEqual([]);
    expect((await one(kept.id)).values).toMatchObject({
      reminder: 'The invoice waits.',
      reminded: day(0),
      step: 'Sent',
    });
  });

  test('what was invoiced leaves out what has not left, and what was cancelled', async () => {
    const views = (await ada.get(`${at}/views`)).body.map((v: any) => v.view);
    const billed = async () => {
      const { model, where, measure } = views.find((v: any) => v.name === 'Invoiced before tax');
      const { body } = await ada.post(`${at}/records/summary`, { model, where, measure });
      return body.total;
    };
    const cents = (total: any) => Math.round(Number(total.value) * 100);
    const before = await billed();
    const bill = await make('Invoices', {
      title: 'By mistake',
      client,
      lines: [{ what: 'Drawing', quantity: 1, price: eur('50.00'), rate: 20 }],
    });
    expect(await billed()).toEqual(before);
    await change(bill, { step: 'Sent' });
    // Written without a quote, it counts all the same.
    expect(cents(await billed()) - cents(before)).toBe(5000);
    await change(bill, { step: 'Cancelled' });
    expect(await billed()).toEqual(before);
    const months = views.find((v: any) => v.name === 'Invoiced, month by month');
    expect(months.measure).toEqual({ of: 'sum', field: 'net' });
  });

  test('10. taken elsewhere: its documents and what it gathers go with it', async () => {
    const models = Object.values(of);
    const { body } = await ada.post(`${at}/apps/pack`, { name: 'Sales', models });
    expect(body.file.papers).toHaveLength(3);
    const there = `/v1/c/${(await ada.post('/v1/companies', { name: 'Other' })).body.id}`;
    const { status, body: made } = await ada.post(`${there}/apps`, { file: body.file });
    expect(status, JSON.stringify(made)).toBe(201);
    const found = Object.fromEntries(
      (await ada.get(`${there}/models`)).body.map((m: any) => [m.name, m]),
    );
    const owes = found['Clients'].fields.find((f: any) => f.key === 'owes');
    expect(owes.calc.gather[0].model).toBe(found['Invoices'].id);
    // Its tables lead to one another: they leave together.
    const { body: apps } = await ada.get(`${there}/apps`);
    const gone = await ada.delete(`${there}/apps/${apps.installed[0].id}`);
    expect(gone.status, JSON.stringify(gone.body)).toBeLessThan(300);
    expect((await ada.get(`${there}/models`)).body).toEqual([]);
  });
});
