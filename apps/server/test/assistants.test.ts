import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import {
  Client,
  type OAuthClientProvider,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();
const BACK = 'http://localhost:4111/back';
const READS = [
  'describe_models',
  'search_records',
  'list_records',
  'summarize_records',
  'read_record',
  'list_team',
  'list_matters',
  'read_matter',
  'list_waiting',
];
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('assistants', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let at: string;
  let company: string;
  let model: any;
  const code = (a: any) => [a.status, a.body?.error?.code];

  /** Speaks to the door the way any program does. */
  async function ask(key: string, method: string, params: object = {}) {
    const answer = await fetch(`${world.url}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    return { status: answer.status, body: (await answer.json()) as any };
  }
  async function use(key: string, name: string, given: object = {}) {
    const { body } = await ask(key, 'tools/call', { name, arguments: given });
    const text = body.result.content[0].text as string;
    return body.result.isError ? { refused: text } : JSON.parse(text);
  }
  const names = async (key: string) =>
    (await ask(key, 'tools/list')).body.result.tools.map((t: any) => t.name).sort();
  const keyOf = async (who: Person, level: string, name = 'Script', where = at) =>
    (await who.post(`${where}/assistants`, { name, level })).body.key as string;

  /** What a program sends a person with, by hand. */
  async function asked(more: object = {}, places = [BACK]) {
    const { body } = await world.call('', 'POST', '/oauth/register', {
      client_name: 'Desk helper',
      redirect_uris: places,
    });
    const verifier = randomBytes(32).toString('base64url');
    return {
      verifier,
      query: {
        client_id: body.client_id as string,
        redirect_uri: BACK,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        state: 's1',
        ...more,
      },
    };
  }
  async function token(form: Record<string, string>) {
    const answer = await fetch(`${world.url}/oauth/token`, {
      method: 'POST',
      body: new URLSearchParams(form),
    });
    return { status: answer.status, body: (await answer.json()) as any };
  }
  const swap = (c: string, verifier: string, to = BACK) =>
    token({ grant_type: 'authorization_code', code: c, code_verifier: verifier, redirect_uri: to });

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    company = (await ada.post('/v1/companies', { name: 'Acme' })).body.id;
    at = `/v1/c/${company}`;
    await world.join(at, ada, bob, 'member');
    const file = (await ada.get(`${at}/apps/ready/content-team`)).body;
    expect((await ada.post(`${at}/apps`, { file })).status).toBe(201);
    model = (await ada.get(`${at}/models`)).body.find((m: any) => m.name === 'Contents');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('the official client finds its way from the one address, and comes back by itself', async () => {
    let sent: URL | undefined;
    const kept: { client?: any; tokens?: any; verifier?: string } = {};
    const provider: OAuthClientProvider = {
      redirectUrl: BACK,
      clientMetadata: { client_name: 'Desk helper', redirect_uris: [BACK] },
      clientInformation: () => kept.client,
      saveClientInformation: (c) => void (kept.client = c),
      tokens: () => kept.tokens,
      saveTokens: (t) => void (kept.tokens = t),
      redirectToAuthorization: (to) => void (sent = to),
      saveCodeVerifier: (v) => void (kept.verifier = v),
      codeVerifier: () => kept.verifier!,
      state: () => 'mine',
    };
    const open = () =>
      new StreamableHTTPClientTransport(new URL(`${world.url}/mcp`), { authProvider: provider });
    const first = open();
    await expect(new Client({ name: 'x', version: '1' }).connect(first)).rejects.toThrow(
      UnauthorizedError,
    );
    const page = await fetch(sent!, { redirect: 'manual' });
    const allow = new URL(page.headers.get('location')!, world.url);
    expect(allow.pathname).toBe('/allow');
    const query = Object.fromEntries(allow.searchParams);
    expect((await ada.get(`/v1/me/allow${allow.search}`)).body).toEqual({
      name: 'Desk helper',
      host: 'localhost:4111',
    });
    const { body } = await ada.post('/v1/me/allow', {
      ...query,
      yes: true,
      company,
      level: 'write',
    });
    const back = new URL(body.to);
    expect([back.origin + back.pathname, back.searchParams.get('state')]).toEqual([BACK, 'mine']);
    await first.finishAuth(back.searchParams);

    const client = new Client({ name: 'x', version: '1' });
    await client.connect(open());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('talk_to');
    const read: any = await client.callTool({ name: 'describe_models', arguments: {} });
    expect(read.content[0].text).toContain('Contents');
    // Its hour is over: it renews what it holds, without the person.
    const before = kept.tokens.access_token;
    await inSystem(world.db, (tx) =>
      tx.query("update assistants set access_until = now() - interval '1 second'"),
    );
    await client.callTool({ name: 'list_team', arguments: {} });
    expect(kept.tokens.access_token).not.toBe(before);
    await client.close();
    const [mine] = (await ada.get(`${at}/assistants`)).body.assistants;
    expect(mine).toMatchObject({ name: 'Desk helper', host: 'localhost:4111', level: 'write' });
    expect(mine.used).toBeTruthy();
  });

  test('a code is good once, with its proof, towards a place that was announced', async () => {
    const yes = { yes: true, company, level: 'read' };
    const give = async () => {
      const one = await asked();
      const { body } = await ada.post('/v1/me/allow', { ...one.query, ...yes });
      return { ...one, code: new URL(body.to).searchParams.get('code')! };
    };
    const good = await give();
    const got = await swap(good.code, good.verifier);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600 });
    expect((await swap(good.code, good.verifier)).body).toEqual({ error: 'invalid_grant' });
    // A wrong proof loses the code, even for who has the right one.
    const lost = await give();
    expect((await swap(lost.code, 'wrong')).status).toBe(400);
    expect((await swap(lost.code, lost.verifier)).status).toBe(400);
    const moved = await give();
    expect((await swap(moved.code, moved.verifier, 'http://localhost:4111/other')).status).toBe(
      400,
    );
    // An answer may be lost on the way: the one before stays good until the new one is used.
    const renew = (t: string) => token({ grant_type: 'refresh_token', refresh_token: t });
    const [a, b] = [await renew(got.body.refresh_token), await renew(got.body.refresh_token)];
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await renew(b.body.refresh_token)).status).toBe(200);
    expect((await renew(got.body.refresh_token)).status).toBe(400);
    expect((await token({ grant_type: 'password' })).body.error).toBe('unsupported_grant_type');

    for (const redirect_uri of ['https://evil.example/back', 'http://localhost:4111/other']) {
      const { query } = await asked({ redirect_uri });
      expect(code(await ada.post('/v1/me/allow', { ...query, ...yes }))).toEqual([
        400,
        'allow_broken',
      ]);
    }
    // On this computer, only the port changes.
    const port = await asked({ redirect_uri: 'http://localhost:9000/back' });
    expect((await ada.post('/v1/me/allow', { ...port.query, ...yes })).status).toBe(200);
    const { query } = await asked();
    const forged = { ...query, client_id: `${query.client_id.split('.')[0]}.AAAA` };
    expect((await ada.post('/v1/me/allow', { ...forged, ...yes })).status).toBe(400);
    for (const place of ['javascript:alert(1)', 'http://example.org/back', 'data:text/html,x'])
      expect(
        (await world.call('', 'POST', '/oauth/register', { redirect_uris: [place] })).status,
      ).toBe(400);
  });

  test('to refuse makes nothing, and nobody lets a program in where they are not', async () => {
    const eve = await world.person('eve');
    const { query } = await asked();
    const { body } = await eve.post('/v1/me/allow', { ...query, yes: false });
    const back = new URL(body.to).searchParams;
    expect([back.get('error'), back.get('state'), back.get('code')]).toEqual([
      'access_denied',
      's1',
      null,
    ]);
    const tried = await eve.post('/v1/me/allow', { ...query, yes: true, company, level: 'read' });
    expect(tried.status).toBeGreaterThanOrEqual(403);
    expect((await world.call('', 'GET', '/v1/me/allow')).status).toBe(401);
  });

  test('each level has its own tools, and nothing else is there', async () => {
    const [read, propose, write] = await Promise.all(
      ['read', 'propose', 'write'].map((level) => keyOf(ada, level)),
    );
    const base = [...READS, 'save_record', 'list_blocks', 'propose_model'];
    expect(await names(read!)).toEqual([...READS].sort());
    expect(await names(propose!)).toEqual([...base].sort());
    expect(await names(write!)).toEqual([...base, 'talk_to', 'write_in_matter'].sort());
    expect((await use(read!, 'save_record', { model: model.id, values: {} })).refused).toMatch(
      'no such tool',
    );
    expect((await use(propose!, 'talk_to', { to: bob.id, text: 'Hi' })).refused).toMatch(
      'no such tool',
    );
  });

  test('to propose waits for the person, who decides in Suscito', async () => {
    const key = await keyOf(bob, 'propose', 'Notes');
    const told = await use(key, 'save_record', {
      model: model.id,
      values: { title: 'From outside', state: 'Idea' },
      reason: 'Asked on the phone',
    });
    expect(told.refused).toBeUndefined();
    expect(told.state).toMatch('a person will decide');
    const [waits] = await use(key, 'list_waiting');
    expect(waits.decide_at).toContain(`/c/${company}/requests/`);
    const id = waits.decide_at.split('/').pop();
    const found = async () =>
      (await use(key, 'list_records', { model: model.id })).records.filter(
        (r: any) => r.values.title === 'From outside',
      );
    expect(await found()).toEqual([]);
    expect((await bob.post(`${at}/requests/${id}`, { do: 'accept' })).status).toBe(204);
    expect((await found())[0].sources.title.how).not.toBe('said');
  });

  test('what it does is in the name of the person, and says through what', async () => {
    const key = await keyOf(ada, 'write', 'Pocket');
    const made = await use(key, 'save_record', {
      model: model.id,
      values: { title: 'Mine', state: 'Idea' },
    });
    const history = (await ada.get(`${at}/changes?record=${made.record}`)).body;
    expect(JSON.stringify(history)).toContain('assistant:Pocket');
    const { matter } = await use(key, 'talk_to', { to: bob.id, text: 'Hello from my phone' });
    const seen = (await bob.get(`${at}/cases/${matter}`)).body;
    expect(seen.messages[0]).toMatchObject({
      actor: { kind: 'person', id: ada.id },
      text: 'Hello from my phone',
      through: 'Pocket',
    });
    expect((await use(key, 'talk_to', { to: 'nobody', text: 'x' })).refused).toMatch('nobody');
  });

  test('never more than the person, at once', async () => {
    const own = (await use(await keyOf(ada, 'write'), 'talk_to', { to: bob.id, text: 'Secret' }))
      .matter;
    const cid = await world.person('cid');
    await world.join(at, ada, cid, 'member');
    const key = await keyOf(cid, 'write', 'Cid');
    expect((await use(key, 'read_matter', { id: own })).refused).toBeTruthy();
    expect((await use(key, 'write_in_matter', { matter: own, text: 'x' })).refused).toBeTruthy();
    expect(JSON.stringify(await use(key, 'list_matters'))).not.toContain(own);
    // Another company knows nothing of this one.
    const other = `/v1/c/${(await cid.post('/v1/companies', { name: 'Other' })).body.id}`;
    const away = await keyOf(cid, 'write', 'Away', other);
    expect((await use(away, 'list_records', { model: model.id })).refused).toBeTruthy();

    expect((await ada.post(`${at}/members/${cid.id}`, { role: 'reader' })).status).toBe(204);
    expect(await names(key)).toEqual([...READS].sort());
    expect((await ada.delete(`${at}/members/${cid.id}`)).status).toBe(204);
    expect((await ask(key, 'tools/list')).status).toBe(401);
  });

  test('taken away, it is closed at the next call; nobody touches those of another', async () => {
    const key = await keyOf(ada, 'read', 'Short');
    const list = async (who: Person) => (await who.get(`${at}/assistants`)).body.assistants;
    const one = (await list(ada)).find((a: any) => a.name === 'Short');
    expect((await list(bob)).some((a: any) => a.id === one.id)).toBe(false);
    expect((await bob.delete(`${at}/assistants/${one.id}`)).status).toBe(404);
    expect(JSON.stringify(await list(ada))).not.toContain(key);
    expect((await ada.delete(`${at}/assistants/${one.id}`)).status).toBe(204);
    const shut = await fetch(`${world.url}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}` },
      body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
    });
    expect(shut.status).toBe(401);
    expect(shut.headers.get('www-authenticate')).toContain('/.well-known/oauth-protected-resource');
  });
});
