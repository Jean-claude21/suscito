import { inSystem } from '@kete/core';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotSent } from '../src/platform/mail.ts';
import { loadPages } from '../src/platform/pages.ts';
import { createWorld, standIn, PASSWORD, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('server', () => {
  let w: World;
  beforeAll(async () => {
    w = await createWorld(url!);
  });
  afterAll(async () => {
    await w?.stop();
    // Nothing failed quietly in the background.
    expect(w?.errors).toEqual([]);
  });

  const deliver = async (door: string, body: object) => {
    const answer = await fetch(door, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: answer.status, body: (await answer.json()) as { case: string } };
  };
  type Person = Awaited<ReturnType<World['person']>>;
  const oneRequest = (p: Person, path: string, kind = 'action') =>
    until(async () => {
      const { body } = await p.get(`${path}/requests?mine=1`);
      return body.find((r: { kind: string }) => r.kind === kind);
    });
  const toAsk = async (p: Person, c: Awaited<ReturnType<World['company']>>, from: string) => {
    const { body } = await deliver(c.door, { from, subject: 'A table', text: 'An oak table' });
    return { id: body.case, ask: await oneRequest(p, c.path) };
  };
  const mailTo = (to: string) => w.sent.filter((m) => m.to === to);

  it('goes from a message outside to an accepted answer, then finds the case again', async () => {
    const jean = await w.person('jean');
    const c = await w.company(jean);
    await w.machine(jean);
    const from = 'anne@client.org';
    const { id, ask } = await toAsk(jean, c, from);
    expect(mailTo(from)).toEqual([]);
    expect(ask.body.values.text).toContain('An oak table');
    // The person was told by mail, their page not being open.
    await until(async () => mailTo(jean.email).some((m) => m.text.includes(ask.id)));
    const change = { do: 'accept', values: { text: 'Yes, of course.' } };
    expect((await jean.post(`${c.path}/requests/${ask.id}`, change)).status).toBe(204);
    expect((await jean.post(`${c.path}/requests/${ask.id}`, change)).status).toBe(409);
    const [mail] = await until(async () => mailTo(from).length > 0 && mailTo(from));
    expect(mail).toMatchObject({
      text: 'Yes, of course.',
      subject: expect.stringContaining('Re: A table ['),
    });
    const found = await jean.get(`${c.path}/search?q=anne`);
    expect(found.body).toHaveLength(1);

    const again = { from: `Anne <${from}>`, subject: `Re: ${mail!.subject}`, text: 'Two, in fact' };
    expect((await deliver(c.door, again)).body.case).toBe(id);
    // The same while the sending is not noted as done yet.
    const state = (now: string) =>
      inSystem(w.db, (tx) =>
        tx.query('update actions set state = $2 where case_id = $1', [id, now]),
      );
    await until(async () => (await state('doing')).rowCount);
    expect((await deliver(c.door, again)).body.case).toBe(id);
    await state('done');
    // Someone else who copies the mark opens another case.
    const other = await deliver(c.door, { ...again, from: 'thief@else.org' });
    expect(other.body.case).not.toBe(id);
    await until(async () => {
      const { body } = await jean.get(`${c.path}/cases/${id}`);
      return body.facts.filter((f: { name: string }) => f.name === 'need').length === 2;
    });
    expect(mailTo(from)).toHaveLength(1);
  });

  it('counts a message delivered twice once, even at the same moment', async () => {
    const p = await w.person('twice');
    const c = await w.company(p);
    const m = { id: 'm-1', from: 'a@b.org', text: 'Hello' };
    const all = await Promise.all([1, 2, 3].map(() => deliver(c.door, m)));
    expect(new Set(all.map((a) => a.body.case)).size).toBe(1);
    expect((await p.get(`${c.path}/cases`)).body).toHaveLength(1);
    expect((await deliver(`${w.url}/in/wrong`, m)).status).toBe(404);
  });

  it('shows nothing of a company to others, on any route', async () => {
    const owner = await w.person('owner');
    const c = await w.company(owner);
    const { body } = await deliver(c.door, { from: 'a@b.org', text: 'Secret' });
    const stranger = await w.person('stranger');
    const own = await w.company(stranger, 'Other');
    const model = (await owner.get(`${c.path}/models`)).body[0].id;
    for (const path of [
      'models',
      'members',
      'cases',
      `cases/${body.case}`,
      'requests',
      'work',
      'changes',
      'search?q=a',
      'events',
    ])
      expect([path, (await stranger.get(`${c.path}/${path}`)).status]).toEqual([path, 404]);
    for (const path of [
      'changes',
      'agents',
      'attributions',
      'messages',
      'talks',
      'members',
      'door',
      `cases/${body.case}/say`,
      `export/${model}`,
      `import/${model}`,
      `import/${model}/look`,
    ])
      expect([path, (await stranger.post(`${c.path}/${path}`, { text: 'x' })).status]).toEqual([
        path,
        404,
      ]);
    // Nor by naming its things from their own company.
    expect((await stranger.get(`${own.path}/cases/${body.case}`)).status).toBe(404);
    expect((await stranger.post(`${own.path}/export/${model}`, {})).status).toBe(404);
    const talk = { with: [{ kind: 'agent', id: c.nora.id }], text: 'Hi' };
    expect((await stranger.post(`${own.path}/talks`, talk)).status).toBe(404);
    expect((await w.call('', 'GET', `${c.path}/models`)).status).toBe(401);
  });

  it('gives each role what it may do, and an invitation to one address, once', async () => {
    const admin = await w.person('admin');
    const c = await w.company(admin);
    const invite = async (p: Person, role: string) => {
      const { body } = await admin.post(`${c.path}/members`, { email: p.email, role });
      return { token: new URL(body.link).searchParams.get('token') };
    };
    const reader = await w.person('reader');
    const member = await w.person('member');
    const token = await invite(reader, 'reader');
    expect((await member.post('/v1/join', token)).status).toBe(404);
    expect((await reader.post('/v1/join', token)).status).toBe(200);
    expect((await reader.post('/v1/join', token)).status).toBe(404);
    await member.post('/v1/join', await invite(member, 'member'));

    const model = (await admin.get(`${c.path}/models`)).body[0].id;
    const create = { ops: [{ kind: 'record.create', model, values: { title: 'Anne' } }] };
    expect((await reader.get(`${c.path}/models`)).status).toBe(200);
    expect((await reader.post(`${c.path}/changes`, create)).status).toBe(403);
    expect((await reader.post(`${c.path}/messages`, { from: 'a', text: 'b' })).status).toBe(403);
    expect((await member.post(`${c.path}/changes`, create)).body.state).toBe('applied');
    expect((await member.post(`${c.path}/agents`, { definition: { name: 'X' } })).status).toBe(403);
    expect((await member.post(`${c.path}/members/${member.id}`, { role: 'admin' })).status).toBe(
      403,
    );
    expect(
      (await admin.post(`${c.path}/members/${admin.id}`, { role: 'reader' })).body.error.code,
    ).toBe('last_admin');
    expect((await admin.delete(`${c.path}/members/${admin.id}`)).status).toBe(409);
    // Away: their requests go to someone who can answer.
    const away = (standIn: string) =>
      admin.put(`${c.path}/members/${admin.id}/absence`, { standIn });
    expect((await away(reader.id)).status).toBe(409);
    expect((await away(member.id)).status).toBe(204);
    await w.machine(admin);
    await deliver(c.door, { from: 'a@b.org', subject: 's', text: 't' });
    const ask = await oneRequest(member, c.path);
    expect((await reader.post(`${c.path}/requests/${ask.id}`, { do: 'accept' })).status).toBe(403);
    expect((await member.post(`${c.path}/requests/${ask.id}`, { do: 'refuse' })).status).toBe(204);
  });

  it('protects accounts', async () => {
    const p = await w.person('lea');
    const form = { email: p.email, name: 'x', password: PASSWORD, confirm: PASSWORD, terms: true };
    const up = async (more: object) =>
      (await w.call('', 'POST', '/auth/sign-up', { ...form, ...more })).body.error.code;
    expect(await up({})).toBe('email_taken');
    expect(await up({ email: 'n@example.org', terms: false })).toBe('terms_not_accepted');
    expect(await up({ email: 'n@example.org', confirm: 'else' })).toBe('passwords_differ');
    // Known or not, the answer is the same.
    for (const email of [p.email, 'nobody@example.org'])
      expect((await w.call('', 'POST', '/auth/forgot', { email })).status).toBe(204);
    const [mail] = await until(async () => mailTo(p.email).length > 0 && mailTo(p.email));
    const token = /token=(\S+)/.exec(mail!.text)![1];
    const reset = { token, password: 'another password', confirm: 'another password' };
    expect((await w.call('', 'POST', '/auth/reset', reset)).status).toBe(204);
    expect((await w.call('', 'POST', '/auth/reset', reset)).status).toBe(400);
    expect((await p.get('/v1/me')).status).toBe(401);
    // A page may ask who is there: nobody is an answer.
    expect(await p.get('/auth/me')).toMatchObject({ status: 200, body: null });
    const signIn = (password: string) =>
      w.call('', 'POST', '/auth/sign-in', { email: p.email, password });
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn('another password')).status).toBe(200);
    for (let i = 0; i < 10; i++) await signIn('guess');
    expect((await signIn('guess')).status).toBe(429);
  });

  it('refuses a write another site would make', async () => {
    const p = await w.person('cross');
    const write = (headers: Record<string, string>) =>
      fetch(`${w.url}/v1/companies`, {
        method: 'POST',
        headers: { cookie: p.jar, ...headers },
        body: '{"name":"X"}',
      }).then((r) => r.status);
    expect(await write({ 'content-type': 'text/plain' })).toBe(403);
    expect(await write({ 'content-type': 'application/json', origin: 'https://evil.org' })).toBe(
      403,
    );
    expect(await write({ 'content-type': 'application/json', origin: w.url })).toBe(201);
  });

  it('closes a run with its token, and keeps machines apart', async () => {
    const p = await w.person('run');
    const c = await w.company(p);
    const { body: mine } = await p.post('/v1/me/machines', { name: 'Desk' });
    const q = await w.person('other-machine');
    const { body: theirs } = await q.post('/v1/me/machines', { name: 'Desk' });
    await deliver(c.door, { from: 'a@b.org', text: 'x' });
    const ask = (path: string, token: string, body: object = { programs: ['x'], busy: false }) =>
      fetch(w.url + path, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await ask('/machine/claim', theirs.token)).status).toBe(204);
    expect((await ask('/machine/claim', 'nobody')).status).toBe(401);
    const job = (await (await ask('/machine/claim', mine.token)).json()) as {
      run: string;
      space: string;
      door: { token: string };
    };
    const end = { space: job.space, how: 'done' };
    expect((await ask(`/machine/runs/${job.run}/end`, theirs.token, end)).status).toBe(404);
    const tool = async (name: string, args: object) =>
      (await (
        await ask('/mcp', job.door.token, {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        })
      ).json()) as { result: { isError?: boolean; content: { text: string }[] } };
    expect((await tool('read_case', {})).result.isError).toBeUndefined();
    expect((await tool('publish_result', { what: 'x' })).result.isError).toBeUndefined();
    const late = (await tool('read_case', {})).result;
    expect(late).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('over') }],
    });
    expect(
      (await ask('/mcp', job.door.token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status,
    ).toBe(410);
  });

  it('never sends again what may have left, and says what did not', async () => {
    const p = await w.person('post');
    const c = await w.company(p);
    await w.machine(p);
    try {
      w.post.fail = () => new Error('line cut');
      const first = await toAsk(p, c, 'one@client.org');
      await p.post(`${c.path}/requests/${first.ask.id}`, { do: 'accept' });
      const unsure = await oneRequest(p, c.path, 'trouble');
      expect(unsure.body.problem).toBe('action_unsure');
      w.post.fail = () => new NotSent('mail 422');
      // The person knows it did not arrive: they ask for it again.
      await p.post(`${c.path}/requests/${unsure.id}`, { do: 'retry' });
      const failed = await oneRequest(p, c.path, 'trouble');
      expect(failed.body.problem).toBe('action_failed');
      delete w.post.fail;
      await p.post(`${c.path}/requests/${failed.id}`, { do: 'retry' });
      await until(async () => mailTo('one@client.org').length === 1);
    } finally {
      delete w.post.fail;
    }
  });

  it('waits for a person signed out, and goes on when their machine is back', async () => {
    const p = await w.person('signed');
    const c = await w.company(p);
    const lost = await w.machine(p, { SIGNED_OUT: '1' });
    const { body } = await deliver(c.door, { from: 'a@b.org', subject: 's', text: 't' });
    await until(async () => (await p.get('/v1/me')).body.machines[0].state === 'signed_out');
    expect((await p.get(`${c.path}/cases/${body.case}`)).body.runs[0]).toMatchObject({
      state: 'ready',
      attempts: 0,
    });
    await lost.stop();
    // The same machine, its problem kept, comes back signed in.
    const { startMachine } = await import('@suscito/machine');
    const back = startMachine({
      server: w.url,
      token: lost.token,
      agents: [standIn()],
    });
    await oneRequest(p, c.path);
    await back.stop();
    expect((await p.get('/v1/me')).body.machines[0].state).toBe('away');
  });

  it('goes on with the next subscription when the first is at its limit', async () => {
    const p = await w.person('two');
    const c = await w.company(p);
    const { body } = await p.post('/v1/me/machines', { name: 'Desk' });
    const { startMachine } = await import('@suscito/machine');
    const log: string[] = [];
    const machine = startMachine({
      server: w.url,
      token: body.token,
      agents: [standIn({ LIMIT: '1' }, 'first'), standIn({}, 'second')],
      log: (line) => log.push(line),
    });
    try {
      await deliver(c.door, { from: 'a@b.org', subject: 's', text: 't' });
      await oneRequest(p, c.path);
      expect((await p.get('/v1/me')).body.machines[0]).toMatchObject({
        agents: ['first', 'second'],
        state: 'on',
      });
      // Tried once, then left alone until it comes back.
      expect(log.filter((l) => l === 'first: limit')).toHaveLength(1);
    } finally {
      await machine.stop();
    }
  });

  it('does not begin twice what one subscription left half done', async () => {
    const p = await w.person('half');
    const c = await w.company(p);
    const { body } = await p.post('/v1/me/machines', { name: 'Desk' });
    const { startMachine } = await import('@suscito/machine');
    const machine = startMachine({
      server: w.url,
      token: body.token,
      agents: [standIn({ LIMIT: 'late' }, 'first'), standIn({}, 'second')],
    });
    try {
      const at = await deliver(c.door, { from: 'a@b.org', subject: 's', text: 't' });
      await oneRequest(p, c.path);
      const { runs } = (await p.get(`${c.path}/cases/${at.body.case}`)).body;
      expect(runs).toHaveLength(2);
    } finally {
      await machine.stop();
    }
  });

  it('answers in a conversation', async () => {
    const p = await w.person('talk');
    const c = await w.company(p);
    await w.machine(p);
    const { body } = await p.post(`${c.path}/talks`, {
      with: [{ kind: 'agent', id: c.nora.id }],
      text: 'Hello',
    });
    // Nora of this test only reads messages from outside: another agent answers here.
    expect(body.kind).toBe('talk');
    const { body: lou } = await p.post(`${c.path}/agents`, { definition: { name: 'Lou' } });
    const talk = await p.post(`${c.path}/talks`, {
      with: [{ kind: 'agent', id: lou.id }],
      text: 'Good morning',
    });
    const said = await until(async () => {
      const { body: s } = await p.get(`${c.path}/cases/${talk.body.id}`);
      return s.messages[1]?.text;
    });
    expect(said).toContain('You said: Good morning');
  });

  it('installs a first loop once, ready to use', async () => {
    const zoe = await w.person('zoe');
    const { body } = await zoe.post('/v1/companies', { name: 'New' });
    const c = `/v1/c/${body.id}`;
    const twice = await Promise.all([zoe.post(`${c}/starter`), zoe.post(`${c}/starter`)]);
    expect(twice.map((a) => a.status).sort()).toEqual([201, 409]);
    await w.machine(zoe);
    const at = await zoe.post(`${c}/messages`, { from: 'ann@example.org', text: 'A table?' });
    const ask = await oneRequest(zoe, c);
    expect(ask).toMatchObject({
      caseTitle: 'A table?',
      attribution: 'Prepare the reply',
      body: { values: { to: 'ann@example.org' } },
    });
    // The request is seen while the agent ends its pass: at work, then at rest.
    const { agents } = await until(async () => {
      const now = (await zoe.get(`${c}/work`)).body;
      return !now.busy.length && now;
    });
    expect(agents.find((a: { id: string }) => a.id === ask.agent).definition.name).toBe('Basile');
    const recent = (await zoe.get(`${c}/recent`)).body;
    expect(recent.map((f: { name: string }) => f.name)).toEqual(['reply', 'request', 'message']);
    // Sent back with a remark, it is prepared again with it.
    await zoe.post(`${c}/requests/${ask.id}`, { do: 'refuse', text: 'Say hello first' });
    const again = await until(async () => {
      const open = (await oneRequest(zoe, c)) as typeof ask;
      return open.id !== ask.id && open;
    });
    expect(again.body.values.text).toContain('Say hello first');
    expect(at.body.case).toBe(again.case);
  });

  it('gives the screens at any of their addresses, and nothing else of the disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pages-'));
    await writeFile(join(dir, 'index.html'), '<title>Home</title>');
    await writeFile(join(dir, 'secret.env'), 'no');
    await writeFile(join(dir, 'film.mp4'), '0123456789');
    const pages = (await loadPages(dir))!;
    expect(await pages('/c/1/today')!.text()).toContain('Home');
    expect(pages('/')!.headers.get('content-security-policy')).toContain("default-src 'none'");
    for (const path of ['/v1/nothing', '/health/x', '/secret.env', '/../package.json', '/a.js'])
      expect(pages(path)).toBeUndefined();
    // A film, whole or by the part a device asks for.
    const film = async (range?: string) => {
      const a = pages('/film.mp4', range)!;
      return [a.status, a.headers.get('content-range'), await a.text()];
    };
    expect(await film()).toEqual([200, null, '0123456789']);
    expect(await film('bytes=0-1')).toEqual([206, 'bytes 0-1/10', '01']);
    expect(await film('bytes=7-')).toEqual([206, 'bytes 7-9/10', '789']);
    expect(await film('bytes=-2')).toEqual([206, 'bytes 8-9/10', '89']);
    expect(await film('bytes=8-99')).toEqual([206, 'bytes 8-9/10', '89']);
    expect(await film('bytes=20-')).toEqual([416, 'bytes */10', '']);
    await rm(dir, { recursive: true });
    expect(await loadPages(dir)).toBeNull();
  });

  it('exports what a person sees', async () => {
    const p = await w.person('export');
    const c = await w.company(p);
    const model = (await p.get(`${c.path}/models`)).body[0].id;
    await p.post(`${c.path}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title: 'Éloïse' } }],
    });
    expect((await p.post(`${c.path}/export/${model}`, {})).body.csv).toContain('Éloïse');
  });

  it('asks nothing of the database at rest, nor for its health', async () => {
    await w.engine.settle();
    // What just happened may still plan one look, a second later.
    await new Promise((ok) => setTimeout(ok, 1500));
    let asked = 0;
    const query = w.db.query.bind(w.db);
    const connect = w.db.connect.bind(w.db);
    w.db.query = ((...a: Parameters<typeof query>) => (asked++, query(...a))) as typeof w.db.query;
    w.db.connect = ((...a: []) => (asked++, connect(...a))) as typeof w.db.connect;
    expect((await w.call('', 'GET', '/health')).body.ok).toBe(true);
    await new Promise((ok) => setTimeout(ok, 3000));
    w.db.query = query;
    w.db.connect = connect;
    expect(asked).toBe(0);
  });
});
