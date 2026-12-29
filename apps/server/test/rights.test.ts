import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

/** Ada manages, Bea works, Cyd only reads, Dan leads a team. One page is open, one is closed. */
describe.skipIf(!url)('rights', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let cyd: Person;
  let dan: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let c: string;
  let jobs: string;
  let pay: string;
  let secret: string;
  const field = (kind: string, key: string, more = {}) => ({ kind, key, label: key, ...more });
  const right = (kind: string, id: string, page: string, level: string | null) =>
    ada.put(`${c}/rights`, { who: { kind, id }, page, level });
  const create = async (who: Person, model: string, title: string, values = {}) => {
    const { body } = await who.post(`${c}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title, ...values } }],
    });
    return (body.change?.effects ?? body.effects)?.[0]?.id as string;
  };
  const titles = async (who: Person, model: string) => {
    const { body } = await who.post(`${c}/records/list`, { model });
    return (body.records ?? body).map((r: { title: string }) => r.title).sort();
  };
  const code = (answer: { body: { error?: { code: string } } }) => answer.body.error?.code;
  const get = async (who: Person, path: string, as?: string) => {
    const answer = await fetch(`${world.url}${c}${path}`, {
      headers: { cookie: who.jar, ...(as && { 'x-see-as': as }) },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: answer.status, body: (await answer.json().catch(() => null)) as any };
  };
  /** All that reaches the open page of someone. */
  const listen = async (who: Person) => {
    const stop = new AbortController();
    const answer = await fetch(`${world.url}${c}/events`, {
      headers: { cookie: who.jar },
      signal: stop.signal,
    });
    let text = '';
    void (async () => {
      for await (const part of answer.body!) text += new TextDecoder().decode(part);
    })().catch(() => {});
    return { all: () => text, stop: () => stop.abort() };
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea, cyd, dan] = (await Promise.all(
      ['ada', 'bea', 'cyd', 'dan'].map((name) => world.person(name)),
    )) as [Person, Person, Person, Person];
    home = await world.company(ada);
    c = home.path;
    for (const [who, role] of [
      [bea, 'member'],
      [cyd, 'reader'],
      [dan, 'member'],
    ] as const)
      await world.join(c, ada, who, role);
    const model = async (name: string, fields: object[]) => {
      await ada.post(`${c}/changes`, {
        ops: [
          {
            kind: 'model.create',
            name,
            fields: [field('text', 'title', { label: 'Name' }), ...fields],
          },
        ],
      });
      const { body } = await ada.get(`${c}/models`);
      return body.find((m: { name: string }) => m.name === name).id as string;
    };
    pay = await model('Pay', [
      field('number', 'amount'),
      field('text', 'code', { unique: true }),
      field('file', 'proof'),
    ]);
    jobs = await model('Job', [
      field('who', 'by'),
      field('number', 'price'),
      field('link', 'pay', { model: pay }),
    ]);
    secret = await create(ada, pay, 'Hidden wage', { amount: 87654321, code: 'W1' });
    await create(ada, jobs, 'Ada job', { price: 10, pay: secret });
    await create(ada, jobs, 'For Bea', { price: 20, by: bea.id });
    await create(bea, jobs, 'Bea job', { price: 40 });
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('nothing is closed until someone closes it, and only who manages does', async () => {
    expect(await titles(bea, pay)).toEqual(['Hidden wage']);
    const mine = (await bea.get(`${c}/rights/mine`)).body;
    expect(mine).toMatchObject({ role: 'member', cases: 'write', models: { [pay]: 'write' } });
    expect(code(await bea.get(`${c}/rights`))).toBe('not_allowed');
    const put = { who: { kind: 'everyone', id: '' }, page: pay, level: 'write' };
    expect(code(await bea.put(`${c}/rights`, put))).toBe('not_allowed');
    expect(code(await right('team', ada.id, '*', 'read'))).toBe('bad_request');
    expect(code(await right('one', ada.id, 'cases', 'mine'))).toBe('bad_request');
    expect(code(await right('one', crypto.randomUUID(), pay, 'read'))).toBe('nobody');
    expect(code(await right('one', bea.id, crypto.randomUUID(), 'read'))).toBe('model_unknown');
  });

  test('a closed page is nowhere: no address shows it', async () => {
    const about = await ada.post(`${c}/files?name=x`, {});
    expect(about.status).toBeGreaterThan(0);
    const proof = await fetch(`${world.url}${c}/files?name=wage.txt&on=joined:${secret}`, {
      method: 'POST',
      headers: { cookie: ada.jar, 'content-type': 'application/octet-stream' },
      body: 'four thousand two hundred',
    });
    const file = ((await proof.json()) as { id: string }).id;
    const talk = await ada.post(`${c}/talks`, { record: secret, text: 'Look at this wage' });
    expect(talk.status).toBe(201);
    await ada.post(`${c}/views`, { view: { model: pay, name: 'Wages', kind: 'table' } });

    expect((await right('everyone', '', pay, 'none')).status).toBe(204);
    const raw = async (path: string) => JSON.stringify((await bea.get(`${c}${path}`)).body);
    for (const path of [
      '/models',
      '/views',
      '/changes',
      '/search?q=wage',
      '/search?q=hidden',
      '/cases',
      '/cases?kind=talk',
      '/recent',
      '/links',
      '/files',
      '/requests',
      `/files?on=joined:${secret}`,
    ])
      expect(await raw(path), path).not.toMatch(/wage|87654321/i);
    for (const path of [
      `/records/${secret}`,
      `/records/${secret}/linked`,
      `/records/${secret}/talk`,
      `/files/${file}`,
      `/files/${file}/about`,
      `/cases/${talk.body.id}`,
      `/changes?record=${secret}`,
    ]) {
      const { status, body } = await bea.get(`${c}${path}`);
      expect([200, 404], path).toContain(status);
      expect(JSON.stringify(body), path).not.toMatch(/wage|87654321|amount/i);
    }
    expect((await bea.post(`${c}/export/${pay}`, {})).status).toBe(404);
    const out = await bea.post(`${c}/export/${jobs}`, {});
    expect(out.status).toBe(200);
    expect(out.body.csv).not.toMatch(/wage|87654321/i);
    for (const path of ['list', 'summary']) {
      const asked = { model: pay, count: true, measures: [{ kind: 'count' }] };
      expect((await bea.post(`${c}/records/${path}`, asked)).status, path).toBeGreaterThan(399);
    }
    for (const op of [
      { kind: 'record.create', model: pay, values: { title: 'Mine' } },
      { kind: 'record.update', id: secret, values: { amount: 1 } },
      { kind: 'record.delete', id: secret },
    ])
      expect((await bea.post(`${c}/changes`, { ops: [op] })).status, op.kind).toBeGreaterThan(399);
    expect((await bea.post(`${c}/talks`, { record: secret, text: 'hello' })).status).toBe(404);
    expect((await bea.post(`${c}/cases/${talk.body.id}/say`, { text: 'hello' })).status).toBe(404);
    // Who manages goes on as before.
    expect(await titles(ada, pay)).toEqual(['Hidden wage']);
  });

  test('the most precise rule wins, and a team more never takes away', async () => {
    const people = (...all: Person[]) => all.map(({ id }) => ({ kind: 'person', id }));
    const [desk, money] = await Promise.all(
      ['Desk', 'Money'].map(async (name) => {
        const definition = { name, members: people(bea, dan) };
        return (await ada.post(`${c}/teams`, { definition })).body.id as string;
      }),
    );
    const level = async () => (await bea.get(`${c}/rights/mine`)).body.models[pay] ?? 'none';
    const why = async () =>
      (await ada.get(`${c}/rights/of/${bea.id}`)).body.find(
        (r: { page: string }) => r.page === pay,
      );
    expect(await level()).toBe('none');
    await right('team', desk!, pay, 'read');
    expect(await level()).toBe('read');
    expect(await why()).toMatchObject({ level: 'read', by: 'team', team: desk });
    await right('team', money!, pay, 'none');
    expect(await level()).toBe('read');
    await right('team', money!, pay, 'write');
    expect(await level()).toBe('write');
    await right('one', bea.id, '*', 'none');
    expect(await level()).toBe('write');
    expect((await bea.get(`${c}/rights/mine`)).body.models[jobs]).toBeUndefined();
    await right('one', bea.id, pay, 'mine');
    expect(await level()).toBe('mine');
    expect(await why()).toMatchObject({ by: 'one' });
    for (const [kind, id, page] of [
      ['one', bea.id, pay],
      ['one', bea.id, '*'],
    ] as const)
      await right(kind, id, page, null);
    // A team that goes takes its rights with it.
    for (const team of [desk, money]) await ada.delete(`${c}/teams/${team}`);
    expect(await level()).toBe('none');
    expect((await ada.get(`${c}/rights`)).body).toEqual([
      { kind: 'everyone', id: '', page: pay, level: 'none' },
    ]);
  });

  test('one’s own records: made by them, or naming them; a total counts only those', async () => {
    await right('one', bea.id, jobs, 'mine');
    expect(await titles(bea, jobs)).toEqual(['Bea job', 'For Bea']);
    const { body } = await bea.post(`${c}/records/summary`, {
      model: jobs,
      measure: { of: 'sum', field: 'price' },
    });
    expect(JSON.stringify(body)).toContain('60');
    expect(JSON.stringify(body)).not.toContain('70');
    await right('one', bea.id, jobs, null);
    expect(await titles(bea, jobs)).toHaveLength(3);
  });

  test('whoever only reads never writes, whatever is said', async () => {
    await right('one', cyd.id, jobs, 'write');
    expect((await cyd.get(`${c}/rights/mine`)).body.models[jobs]).toBe('read');
    await right('one', cyd.id, jobs, null);
  });

  test('a value already taken says no more than that', async () => {
    await right('one', bea.id, pay, 'mine');
    const { status, body } = await bea.post(`${c}/changes`, {
      ops: [{ kind: 'record.create', model: pay, values: { title: 'Mine', code: 'W1' } }],
    });
    expect(status).toBeGreaterThan(399);
    expect(body.error.code).toBe('not_unique');
    expect(JSON.stringify(body)).not.toMatch(new RegExp(`${secret}|wage`, 'i'));
    await right('one', bea.id, pay, null);
  });

  test('the cases are a page too: closed, read, and what is said in them', async () => {
    await fetch(home.door, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'zoe@example.org', subject: 'Shelf', text: 'A shelf please' }),
    });
    const held = (await ada.get(`${c}/cases?kind=case`)).body[0];
    await right('everyone', '', 'cases', 'none');
    expect((await bea.get(`${c}/cases?kind=case`)).body).toEqual([]);
    expect((await bea.get(`${c}/cases/${held.id}`)).status).toBe(404);
    expect((await bea.get(`${c}/recent`)).body).toEqual([]);
    await right('everyone', '', 'cases', 'read');
    expect((await bea.get(`${c}/cases/${held.id}`)).status).toBe(200);
    expect(code(await bea.post(`${c}/cases/${held.id}/say`, { text: 'hi' }))).toBe('not_allowed');
    expect(code(await bea.post(`${c}/cases/${held.id}`, { title: 'x' }))).toBe('not_allowed');
    const talk = await bea.post(`${c}/talks`, {
      with: [{ kind: 'person', id: ada.id }],
      text: 'hi',
    });
    expect((await bea.post(`${c}/cases/${talk.body.id}/say`, { text: 'again' })).status).toBe(201);
    await right('everyone', '', 'cases', null);
  });

  test('asked for once, opened by who manages, and told', async () => {
    const page = (await bea.get(`${c}/rights/page/${pay}`)).body;
    expect(page).toEqual({ name: 'Pay', level: 'none', asked: false });
    const ask = () => bea.post(`${c}/rights/ask`, { page: pay, note: 'For the end of the month' });
    const both = await Promise.all([ask(), ask()]);
    expect(both.map((b) => b.status).sort()).toEqual([204, 409]);
    expect((await bea.get(`${c}/rights/page/${pay}`)).body.asked).toBe(true);
    expect((await dan.get(`${c}/requests`)).body).toEqual([]);
    const [asked] = (await ada.get(`${c}/requests?mine=1`)).body.filter(
      (r: { kind: string }) => r.kind === 'access',
    );
    expect(asked.body).toMatchObject({ who: bea.id, name: 'bea', page: pay, title: 'Pay' });
    expect((await dan.get(`${c}/requests/${asked.id}`)).status).toBe(404);
    const say = { do: 'accept', values: { level: 'read' } };
    expect((await dan.post(`${c}/requests/${asked.id}`, say)).status).toBe(404);
    expect((await ada.post(`${c}/requests/${asked.id}`, say)).status).toBe(204);
    expect((await bea.get(`${c}/rights/mine`)).body.models[pay]).toBe('read');

    await dan.post(`${c}/rights/ask`, { page: pay });
    const [again] = (await ada.get(`${c}/requests?mine=1`)).body.filter(
      (r: { kind: string }) => r.kind === 'access',
    );
    expect((await ada.post(`${c}/requests/${again.id}`, { do: 'refuse' })).status).toBe(204);
    expect((await dan.get(`${c}/rights/mine`)).body.models[pay]).toBeUndefined();
    await world.engine.settle();
    await right('one', bea.id, pay, null);
  });

  test('an agent gives no more than the person who asks sees, and names who can', async () => {
    await world.machine(ada);
    const ask = async (who: Person, agent: string, text: string) => {
      const talk = await who.post(`${c}/talks`, { with: [{ kind: 'agent', id: agent }], text });
      return until(async () => {
        const { messages } = (await who.get(`${c}/cases/${talk.body.id}`)).body;
        return messages.length > 1 && (messages.at(-1).text as string);
      });
    };
    const nora = home.nora.id;
    const { agents } = (await ada.get(`${c}/work`)).body;
    const paul = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Paul');
    // What is closed to everyone is closed to the agents too, until it is opened to one.
    for (const agent of [nora, paul.id]) await right('one', agent, pay, 'write');
    const list = `USE list_records {"model":"${pay}"}`;
    expect(await ask(ada, nora, list)).toContain('Hidden wage');
    for (const what of [
      list,
      `USE read_record {"id":"${secret}"}`,
      'USE search_records {"text":"wage"}',
      'USE describe_models {"all":true}',
    ])
      expect(await ask(bea, nora, what), what).not.toMatch(/wage|87654321|amount/i);
    const told = await ask(bea, nora, 'USE read_case {"all":true}');
    expect(told).toContain('to_the_person_who_asks');
    expect(told).toContain(`${c.replace('/v1', '')}/base/${pay}`);

    await right('one', nora, pay, 'none');
    const closed = await ask(ada, nora, 'USE read_case {"all":true}');
    expect(closed).toMatch(/to_you/);
    expect(closed).toContain('Paul');
    // What is said here is what happens.
    const check = async (person: Person, agent: string) =>
      (await ada.get(`${c}/rights/check?person=${person.id}&agent=${agent}&page=${pay}`)).body;
    expect(await check(ada, nora)).toMatchObject({
      yes: false,
      person: { by: 'role' },
      agent: { sees: false, by: 'one' },
      others: [paul.id],
    });
    expect(await check(ada, paul.id)).toMatchObject({ yes: true });
    expect(await check(bea, paul.id)).toMatchObject({
      yes: false,
      person: { level: 'none', by: 'everyone' },
      agent: { sees: true },
    });
    await right('one', nora, pay, 'write');
  }, 40_000);

  test('in a group, what one of them may not see is answered in private', async () => {
    const group = await ada.post(`${c}/talks`, {
      with: [
        { kind: 'person', id: bea.id },
        { kind: 'agent', id: home.nora.id },
      ],
      title: 'Together',
      group: true,
    });
    const heard = await listen(bea);
    const heardByAda = await listen(ada);
    await ada.post(`${c}/cases/${group.body.id}/say`, {
      text: `@Nora USE list_records {"model":"${pay}"}`,
    });
    const story = async (who: Person, id: string) => (await who.get(`${c}/cases/${id}`)).body;
    const left = await until(async () =>
      (await story(ada, group.body.id)).messages.find((m: { aside: unknown }) => m.aside),
    );
    expect(left).toMatchObject({ text: '', aside: { to: ada.id, models: [pay] } });
    const answer = await until(async () => {
      const { messages } = await story(ada, left.aside.talk);
      return messages.length > 1 && messages.at(-1).text;
    });
    expect(answer).toContain('Hidden wage');
    expect(answer).toContain('in private');
    const seen = await story(bea, group.body.id);
    expect(JSON.stringify(seen)).not.toMatch(/wage|87654321/i);
    expect((await bea.get(`${c}/cases/${left.aside.talk}`)).status).toBe(404);
    // Not even while it was being written.
    await until(async () => /saying:.*Hidden wage/.test(heardByAda.all()));
    expect(heard.all()).toContain('case:');
    expect(heard.all()).not.toMatch(/saying|wage/i);
    heard.stop();
    heardByAda.stop();
  });

  test('an assistant sees what its person sees', async () => {
    const { key } = (await bea.post(`${c}/assistants`, { name: 'Mine', level: 'write' })).body;
    const use = async (name: string, args: object) => {
      const answer = await fetch(`${world.url}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      });
      return JSON.stringify(await answer.json());
    };
    expect(await use('describe_models', {})).not.toContain('Pay');
    expect(await use('search_records', { text: 'wage' })).not.toMatch(/Hidden/);
    expect(await use('list_records', { model: pay })).toMatch(/model_unknown/);
    expect(await use('list_records', { model: jobs })).toMatch(/Bea job/);
  });

  test('seen as someone: what they see, nothing private, nothing changed', async () => {
    const talk = await bea.post(`${c}/talks`, {
      with: [{ kind: 'person', id: dan.id }],
      text: 'psst',
    });
    const models = (await get(ada, '/models', bea.id)).body.map((m: { name: string }) => m.name);
    expect(models).toContain('Job');
    expect(models).not.toContain('Pay');
    expect((await get(ada, '/rights/mine', bea.id)).body.role).toBe('member');
    expect((await get(ada, `/cases/${talk.body.id}`, bea.id)).status).toBe(404);
    expect(JSON.stringify((await get(ada, '/cases', bea.id)).body)).not.toContain('psst');
    for (const path of ['/assistants', '/briefings', '/events', `/cases/${talk.body.id}/call`])
      expect((await get(ada, path, bea.id)).status, path).toBe(403);
    const write = await fetch(`${world.url}${c}/changes`, {
      method: 'POST',
      headers: { cookie: ada.jar, 'content-type': 'application/json', 'x-see-as': bea.id },
      body: JSON.stringify({ ops: [] }),
    });
    expect(write.status).toBe(403);
    expect((await get(bea, '/models', ada.id)).status).toBe(403);
    expect((await get(ada, '/models', crypto.randomUUID())).status).toBe(404);
  });

  test('who leads a team shapes it, and lets nobody in', async () => {
    const definition = {
      name: 'Yard',
      members: [bea, dan].map(({ id }) => ({ kind: 'person', id })),
      lead: dan.id,
    };
    const { id } = (await ada.post(`${c}/teams`, { definition })).body;
    const roles = [{ id: crypto.randomUUID(), name: 'Counts', who: bea.id }];
    const save = (who: Person, more: object, parent?: string | null) =>
      who.post(`${c}/teams`, { id, definition: { ...definition, roles, ...more }, parent });
    expect((await save(dan, { purpose: 'Keeps the yard' })).status).toBe(200);
    expect((await save(bea, {})).status).toBe(403);
    expect(
      (await save(dan, { members: [...definition.members, { kind: 'person', id: cyd.id }] }))
        .status,
    ).toBe(403);
    expect((await save(dan, { name: 'Else' })).status).toBe(403);
    expect((await save(dan, { lead: null })).status).toBe(403);
    expect(
      (await dan.post(`${c}/teams`, { definition: { ...definition, name: 'New' } })).status,
    ).toBe(403);
    // Its talk is for its members.
    const talk = await dan.post(`${c}/talks`, { team: id, text: 'Among us' });
    expect(talk.status).toBe(201);
    expect((await cyd.get(`${c}/cases/${talk.body.id}`)).status).toBe(404);
    expect((await bea.get(`${c}/cases/${talk.body.id}`)).status).toBe(200);
  });

  test('someone who goes takes their rights with them', async () => {
    await right('one', cyd.id, jobs, 'none');
    expect((await ada.delete(`${c}/members/${cyd.id}`)).status).toBe(204);
    expect((await ada.get(`${c}/rights`)).body.some((r: { id: string }) => r.id === cyd.id)).toBe(
      false,
    );
    expect((await cyd.get(`${c}/models`)).status).toBe(404);
  });
});
