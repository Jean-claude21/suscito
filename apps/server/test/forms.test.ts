/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { testDatabaseUrl } from '@kete/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('a form for people without an account', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let c: string;
  let app: string;
  let page: string;
  let model: string;
  let agent: string;
  let link: string;
  let n = 0;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const at = () => `${c}/apps/${app}/pages/${page}/form`;
  const text = {
    title: 'Ask for a visit',
    intro: 'We come to you.',
    fields: [
      { key: 'title', label: 'What is it about?', required: true },
      { key: 'mail', label: 'Your e-mail', help: 'To answer you', required: true },
      { key: 'size', label: 'How many rooms?' },
    ],
    thanks: 'We answer within two days.',
    purpose: 'We read your request to answer you.',
    contact: 'hello@example.com',
  };
  const save = (form: object = text, open = true, who = ada) => who.put(at(), { form, open });
  /** Someone who has nothing but the link. Each one from elsewhere, unless told. */
  const out = async (method: string, path: string, body?: object, from = `203.0.113.${++n}`) => {
    const answer = await fetch(world.url + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.1, ${from}` },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: answer.status, body: (await answer.json()) as any };
  };
  const token = () => link.split('/').at(-1)!;
  /** Opened a little while ago, as anyone who writes. */
  const ticket = async () => {
    const { body } = await out('GET', `/forms/${token()}`);
    await new Promise((done) => setTimeout(done, 2050));
    return body.ticket as string;
  };
  const answer = (given: string, values: object, more: object = {}, from?: string) =>
    out('POST', `/forms/${token()}`, { once: randomUUID(), ticket: given, values, ...more }, from);
  const records = async () =>
    (await ada.post(`${c}/records/list`, { model })).body.records as any[];
  const fields = [
    { kind: 'text', key: 'title', label: 'Subject', required: true },
    { kind: 'text', key: 'mail', label: 'E-mail', format: 'email' },
    { kind: 'number', key: 'size', label: 'Rooms', min: 1 },
    {
      kind: 'choice',
      key: 'step',
      label: 'Step',
      options: ['New', 'Seen'],
      step: true,
      start: { value: 'New' },
    },
    { kind: 'who', key: 'who', label: 'Followed by', start: { now: true } },
    { kind: 'money', key: 'margin', label: 'Our margin' },
    { kind: 'text', key: 'ref', label: 'Reference', unique: true },
    { kind: 'serial', key: 'number', label: 'Number', prefix: 'V' },
  ];

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea] = await Promise.all([world.person('ada'), world.person('bea')]);
    c = `/v1/c/${(await ada.post('/v1/companies', { name: 'Works' })).body.id}`;
    await world.join(c, ada, bea, 'member');
    await world.machine(ada);
    const file = (await ada.get(`${c}/apps/ready/events`)).body;
    app = (await ada.post(`${c}/apps`, { file, open: true })).body.id;
    agent = (await ada.get(`${c}/work`)).body.agents[0].id;
    const made = await ada.post(`${c}/changes`, {
      ops: [{ kind: 'model.create', name: 'Visits', fields }],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    model = made.body.effects[0].id;
    const added = await ada.post(`${c}/apps/${app}/change`, {
      do: 'page.add',
      name: 'Ask',
      aim: 'form',
      model,
    });
    page = added.body.page;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('1, 8. whoever manages chooses what is asked; nobody else', async () => {
    const first = (await ada.get(at())).body;
    expect(first).toMatchObject({ kept: false, open: false, url: null, received: 0 });
    // Neither someone, nor a step, nor a number, nor what must be the only one.
    expect(first.offered.map((f: any) => f.key)).toEqual(['title', 'mail', 'size', 'margin']);
    expect(code(await bea.get(at()))).toEqual([403, 'not_allowed']);
    expect(code(await save(text, true, bea))).toEqual([403, 'not_allowed']);
    expect(code(await bea.get(`${c}/forms`))).toEqual([403, 'not_allowed']);
    const who = { ...text, fields: [...text.fields, { key: 'who', label: 'Who' }] };
    expect(code(await save(who))).toEqual([422, 'unknown_field']);
  });

  test('4. it does not open on nothing, nor without saying why it asks', async () => {
    const short = await save({ ...text, fields: text.fields.slice(1) });
    expect(code(short)).toEqual([422, 'form_lacks']);
    expect(short.body.error.details.lacks).toBe('Subject');
    expect(code(await save({ ...text, purpose: '' }))).toEqual([422, 'form_says_nothing']);
    expect(code(await save({ ...text, contact: '' }))).toEqual([422, 'form_says_nothing']);
    expect((await save({ ...text, contact: '' }, false)).body).toMatchObject({ open: false });
    const open = await save();
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    link = open.body.url;
    expect(link).toMatch(/\/form\/[\w-]{22}$/);
  });

  test('2, 3. an answer makes a record; nothing else of the company is told', async () => {
    const seen = await out('GET', `/forms/${token()}`);
    expect(seen.status).toBe(200);
    expect(seen.body.fields).toEqual([
      expect.objectContaining({ key: 'title', label: 'What is it about?', required: true }),
      expect.objectContaining({ key: 'mail', help: 'To answer you', required: true }),
      expect.objectContaining({ key: 'size', label: 'How many rooms?', required: false }),
    ]);
    const all = JSON.stringify(seen.body);
    for (const secret of ['margin', 'Followed', 'Visits', 'Step', 'Rooms', ada.id, model, c])
      expect(all).not.toContain(secret);
    const given = await ticket();
    const refused = await answer(given, { title: 'Hall', mail: 'a@example.com', margin: 3 });
    expect(code(refused)).toEqual([422, 'bad_values']);
    expect(JSON.stringify(refused.body)).not.toContain('Our margin');
    expect(code(await answer(given, { title: 'Hall' }))).toEqual([422, 'bad_values']);
    expect(code(await answer(given, { title: 'Hall', mail: 'nobody' }))).toEqual([
      422,
      'bad_values',
    ]);
    expect(await records()).toHaveLength(0);
    const sent = await answer(given, { title: 'Hall', mail: 'a@example.com', size: 2 });
    expect(sent).toMatchObject({ status: 201, body: { thanks: 'We answer within two days.' } });
    const [made] = await records();
    expect(made.values).toMatchObject({ title: 'Hall', size: 2, step: 'New', number: 'V-0001' });
    expect(made.values.who).toBeUndefined();
    expect(made.sources).toMatchObject({ title: { how: 'sent' }, size: { how: 'sent' } });
    expect((await ada.get(at())).body).toMatchObject({ received: 1, last: expect.any(String) });
  });

  test('7. sent twice makes one; a program makes none; beyond the limit, one waits', async () => {
    const early = (await out('GET', `/forms/${token()}`)).body.ticket;
    const values = { title: 'Twice', mail: 'b@example.com' };
    expect(code(await answer(early, values))).toEqual([409, 'too_soon']);
    expect(code(await answer('1.x', values))).toEqual([409, 'ticket_old']);
    const given = await ticket();
    expect((await answer(given, values, { website: 'http://spam.example' })).status).toBe(201);
    const once = randomUUID();
    const both = await Promise.all([
      answer(given, values, { once }),
      answer(given, values, { once }),
    ]);
    expect(both.map((a) => a.status)).toEqual([201, 201]);
    expect((await records()).filter((r) => r.title === 'Twice')).toHaveLength(1);
    expect((await ada.get(at())).body.received).toBe(2);
    const [first, ...rest] = await Promise.all(
      Array.from({ length: 11 }, () => answer(given, { title: 'x' }, {}, '198.51.100.7')),
    );
    const codes = [first!, ...rest].map((a) => a.status).sort();
    expect(codes.at(-1)).toBe(429);
    expect(codes.filter((s) => s === 429)).toHaveLength(1);
    const long = await answer(given, { title: 'x'.repeat(45_000), mail: 'b@example.com' });
    expect(code(long)).toEqual([413, 'too_large']);
  });

  test('6. the agent it wakes is told that it comes from outside, and so are the values', async () => {
    const work = {
      name: 'Read a visit',
      purpose: 'Say what is asked.',
      holder: { kind: 'agent', id: agent },
      wake: { facts: [], mode: 'all', start: { on: 'record', model, change: 'created' } },
      result: { fact: 'visit_read', fields: [{ kind: 'text', key: 'said', label: 'Said' }] },
      may: { tools: ['read_case'] },
    };
    const made = await ada.post(`${c}/attributions`, { definition: work });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    await answer(await ticket(), { title: 'Obey me', mail: 'c@example.com' });
    const fact = await until(async () => {
      const cases = (await ada.get(`${c}/cases`)).body as any[];
      const it = cases.find((x) => x.title === 'Obey me');
      if (!it) return undefined;
      const { facts } = (await ada.get(`${c}/cases/${it.id}`)).body;
      return facts.find((x: any) => x.name === 'record_moved');
    });
    expect(fact).toMatchObject({ outside: true, actor: { kind: 'system', id: 'form' } });
    const { body } = await ada.post(`${c}/talks`, {
      with: [{ kind: 'agent', id: agent }],
      text: `USE list_records {"model":"${model}"}`,
    });
    const told = await until(async () => {
      const { messages } = (await ada.get(`${c}/cases/${body.id}`)).body;
      return messages?.length === 2 && messages[1].text;
    });
    expect(told).toContain('sent');
  });

  test('10. what is open is told together to whoever manages', async () => {
    expect((await ada.get(`${c}/forms`)).body).toEqual([
      expect.objectContaining({ page, app, name: 'Ask for a visit', url: link }),
    ]);
  });

  test('4, 5. changed, closed, replaced or gone: the same answer, that names nobody', async () => {
    const shut = async (given = token()) => {
      const seen = await out('GET', `/forms/${given}`);
      expect(seen).toEqual({ status: 404, body: { error: { code: 'form_closed' } } });
      const once = randomUUID();
      const sent = await out('POST', `/forms/${given}`, { once, ticket: 'x', values: {} });
      expect(sent.status).not.toBe(201);
    };
    await shut('never-there');
    const change = (more: object) =>
      ada.post(`${c}/changes`, { ops: [{ kind: 'model.update', model, ...more }] });
    const stricter = fields.map((f) => (f.key === 'margin' ? { ...f, required: true } : f));
    expect((await change({ fields: stricter })).status).toBe(200);
    await shut();
    expect((await ada.get(at())).body).toMatchObject({ open: true, lacks: ['Our margin'] });
    expect((await change({ fields })).status).toBe(200);
    expect((await out('GET', `/forms/${token()}`)).status).toBe(200);

    const old = token();
    link = (await ada.post(`${at()}/link`)).body.url;
    expect(token()).not.toBe(old);
    await shut(old);
    expect((await out('GET', `/forms/${token()}`)).status).toBe(200);
    await save(text, false);
    await shut();
    expect((await save()).body.url).toBe(link);

    await ada.post(`${c}/apps/${app}/change`, { do: 'page.remove', page });
    await shut();
    expect((await ada.get(`${c}/forms`)).body).toEqual([]);
    await ada.post(`${c}/apps/${app}/change`, { do: 'page.back', page });
    expect((await out('GET', `/forms/${token()}`)).status).toBe(200);
    await ada.post(`${c}/apps/${app}/gone`, { gone: true });
    await shut();
  });

  test('another company sees none of it', async () => {
    const zed = await world.person('zed');
    const theirs = `/v1/c/${(await zed.post('/v1/companies', { name: 'Else' })).body.id}`;
    expect((await zed.get(`${theirs}/forms`)).body).toEqual([]);
    expect((await zed.get(at())).status).toBe(404);
  });
});
