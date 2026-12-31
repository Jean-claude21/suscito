/* eslint-disable @typescript-eslint/no-explicit-any */
import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createService, type Service } from './service.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('outside tools', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const services: Service[] = [];
  const service = async (way: Parameters<typeof createService>[0]) => {
    const made = await createService(way);
    services.push(made);
    return made;
  };
  const story = async (id: string) => (await ada.get(`${home.path}/cases/${id}`)).body;
  const connect = (who: Person, body: object) => who.post(`${home.path}/tools`, body);
  const listed = async (who: Person) => (await who.get(`${home.path}/tools`)).body as any[];
  const patch = (who: Person, id: string, body: object) =>
    world.call(who.jar, 'PATCH', `${home.path}/tools/${id}`, body);
  const asked = async (who: Person) =>
    ((await who.get(`${home.path}/requests?mine=1`)).body as any[]).filter(
      (r) => r.body.action === 'use_tool',
    );
  const waiting = (who: Person) =>
    until(async () => {
      const all = await asked(who);
      return all.length ? all : undefined;
    });
  /** Says it in a talk, and gives what the agent answers. */
  const say = async (who: Person, name: string, input: object) => {
    const { body } = await who.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text: `USE ${name} ${JSON.stringify(input)}`,
    });
    return body.id as string;
  };
  const answered = (id: string, what = '') =>
    until(async () =>
      (await story(id)).messages.find(
        (m: any) => m.actor.kind === 'agent' && m.text.includes(what),
      ),
    );

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    bob = await world.person('bob');
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.machine(ada);
  });
  afterAll(async () => {
    services.forEach((s) => s.stop());
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('a service opens with nothing, or with a key that never shows again', async () => {
    const open = await connect(ada, { url: (await service('open')).url, name: 'Open' });
    expect(open).toMatchObject({ status: 201, body: { connection: expect.any(String) } });
    const { url } = await service('key');
    expect((await connect(ada, { url })).body.error.code).toBe('key_needed');
    expect((await connect(ada, { url, key: 'wrong' })).body.error.code).toBe('key_refused');
    const { body } = await connect(ada, { url, key: 'a-secret-key', name: 'Keyed' });
    const all = await listed(ada);
    expect(all.map((c) => [c.name, c.state])).toEqual([
      ['Open', 'ready'],
      ['Keyed', 'ready'],
    ]);
    expect(all[1].tools.map((t: any) => [t.name, t.reads, t.right])).toEqual([
      ['list_notes', true, 'alone'],
      ['add_note', false, 'ask'],
    ]);
    expect(JSON.stringify(all)).not.toContain('secret');
    const { rows } = await inSystem(world.db, (tx) => tx.query('select * from connections'));
    expect(JSON.stringify(rows)).not.toContain('a-secret-key');
    for (const id of [open.body.connection, body.connection])
      expect((await ada.delete(`${home.path}/tools/${id}`)).status).toBe(204);
    // A wrong address leaves nothing.
    expect((await connect(ada, { url: 'http://127.0.0.1:1/mcp' })).body.error.code).toBe(
      'service_unreachable',
    );
    expect(await listed(ada)).toEqual([]);
  });

  test('signing in at the service, a token that ends, and one that is lost', async () => {
    const there = await service('sign-in');
    const go = async (link: string, who: Person, headers = {}) => {
      const back = (await fetch(link, { redirect: 'manual', headers })).headers.get('location')!;
      const page = await fetch(back, { redirect: 'manual', headers: { cookie: who.jar } });
      return page.headers.get('location')!;
    };
    // They change their mind there.
    const no = await connect(ada, { url: there.url });
    expect(await go(no.body.go, ada, { 'x-refuse': '1' })).toContain('problem=sign_in_refused');
    // Someone else follows the link: it opens nothing for them, nor for its owner.
    const { body } = await connect(ada, { url: there.url, name: 'Notes' });
    expect(await listed(ada)).toEqual([]);
    expect(await go(body.go, bob)).toContain('problem=not_yours');
    expect(await go(body.go, ada)).toContain(`linked=${body.connection}`);
    const [held] = await listed(ada);
    expect(held).toMatchObject({ name: 'Notes', state: 'ready', shared: false });

    const use = { connection: held.id, tool: 'list_notes', input: {} };
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('Buy paper');
    there.expire();
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('Buy paper');
    expect(there.state.renewed).toBe(1);
    there.expire();
    there.state.lost = true;
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('sign in again');
    expect((await listed(ada))[0].state).toBe('lost');
    const again = await ada.post(`${home.path}/tools/${held.id}/renew`);
    expect(await go(again.body.go, ada)).toContain('linked=');
    there.state.lost = false;
    expect((await listed(ada))[0].state).toBe('ready');
    await ada.delete(`${home.path}/tools/${held.id}`);
  });

  test('a writing waits for its owner, is done once, and the agent goes on', async () => {
    const there = await service('open');
    const { body } = await connect(ada, { url: there.url, name: 'Notes' });
    const use = (text: unknown) => ({
      connection: body.connection,
      tool: 'add_note',
      input: { text },
    });
    // Badly made: told at once, and nobody is asked.
    expect((await answered(await say(ada, 'use_tool', use(3)))).text).toContain('text:');
    expect(await asked(ada)).toEqual([]);

    const talk = await say(ada, 'use_tool', use('Call Zoe'));
    const [ask] = await waiting(ada);
    expect(ask).toMatchObject({ person: ada.id, body: { title: 'Add a note', only: true } });
    expect(there.wrote).toEqual([]);
    const change = await ada.post(`${home.path}/requests/${ask.id}`, {
      do: 'accept',
      values: { tool: 'other' },
    });
    expect(change.status).toBe(400);
    expect((await ada.post(`${home.path}/requests/${ask.id}`, { do: 'accept' })).status).toBe(204);
    expect((await ada.post(`${home.path}/requests/${ask.id}`, { do: 'accept' })).status).toBe(409);
    await answered(talk, 'Accepted');
    const told = await story(talk);
    expect(told.facts.find((f: any) => f.name === 'use_tool_done')).toMatchObject({
      outside: true,
      values: { answer: 'Kept as note 2' },
    });
    expect(there.wrote).toEqual(['Call Zoe']);

    await say(ada, 'use_tool', use('Never'));
    const [no] = await waiting(ada);
    await ada.post(`${home.path}/requests/${no.id}`, { do: 'refuse' });
    expect(there.wrote).toEqual(['Call Zoe']);

    // The line falls after it was done: a person looks, nobody does it again.
    there.state.silent = true;
    await say(ada, 'use_tool', use('Twice?'));
    const [third] = await waiting(ada);
    await ada.post(`${home.path}/requests/${third.id}`, { do: 'accept' });
    const trouble = await until(async () => (await asked(ada)).find((r) => r.kind === 'trouble'));
    expect(trouble.body).toMatchObject({ problem: 'action_unsure', only: true });
    expect(there.wrote).toEqual(['Call Zoe', 'Twice?']);
    await ada.post(`${home.path}/requests/${trouble.id}`, { do: 'accept' });
    expect(
      (await ada.get(`${home.path}/tools/${body.connection}/uses`)).body.map((u: any) => u.outcome),
    ).toEqual(['failed', 'done']);
    there.state.silent = false;

    // Done alone once its owner said so, or never.
    await patch(ada, body.connection, { rights: { add_note: 'alone' } });
    expect((await answered(await say(ada, 'use_tool', use('Alone')))).text).toContain('Kept as');
    await patch(ada, body.connection, { rights: { add_note: 'never' } });
    expect((await answered(await say(ada, 'use_tool', use('Closed')))).text).toContain('no such');
    await ada.delete(`${home.path}/tools/${body.connection}`);
  });

  test('what is for me alone serves nobody else', async () => {
    const there = await service('open');
    const { body } = await connect(bob, { url: there.url, name: 'Bob' });
    const use = { connection: body.connection, tool: 'list_notes', input: {} };
    expect(await listed(ada)).toEqual([]);
    expect((await patch(ada, body.connection, { shared: true })).status).toBe(404);
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('no such');
    // Nor in a group where its owner is with someone else.
    const { body: group } = await bob.post(`${home.path}/talks`, {
      with: [
        { kind: 'agent', id: home.nora.id },
        { kind: 'person', id: ada.id },
      ],
      text: `@Nora USE use_tool ${JSON.stringify(use)}`,
    });
    expect((await answered(group.id)).text).toContain('no such');

    // Shared: Ada's agent reads; a writing is still Bob's to accept, not hers, though she manages.
    await patch(bob, body.connection, { shared: true });
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('Buy paper');
    expect((await patch(ada, body.connection, { shared: false })).status).toBe(403);
    await patch(bob, body.connection, { agents: [] });
    expect((await answered(await say(ada, 'use_tool', use))).text).toContain('no such');
    await patch(bob, body.connection, { agents: [home.nora.id] });
    await say(ada, 'use_tool', { ...use, tool: 'add_note', input: { text: 'From Ada' } });
    const [ask] = await waiting(bob);
    expect((await ada.post(`${home.path}/requests/${ask.id}`, { do: 'accept' })).status).toBe(403);
    expect((await bob.post(`${home.path}/requests/${ask.id}`, { do: 'accept' })).status).toBe(204);
    await until(async () => there.wrote.includes('From Ada'));
    // Who manages may end what is shared.
    expect((await ada.delete(`${home.path}/tools/${body.connection}`)).status).toBe(204);
  });

  test('041. given to an agent or to its team, and how far for each, within the limit of a tool', async () => {
    const there = await service('open');
    const { body } = await connect(ada, { url: there.url, name: 'Notes' });
    const at = `${home.path}/tools/${body.connection}`;
    const put = (who: Person, path: string, given: object = {}) =>
      world.call(who.jar, 'PUT', `${at}/${path}`, given);
    const nora = `agent:${home.nora.id}`;
    // What every agent has is not taken from one.
    expect((await ada.delete(`${at}/on/${nora}`)).body.error.code).toBe('for_every_agent');
    await patch(ada, body.connection, { shared: true, agents: [] });
    const read = { connection: body.connection, tool: 'list_notes', input: {} };
    const write = (text: string) => ({ ...read, tool: 'add_note', input: { text } });
    const answer = async (input: object) =>
      (await answered(await say(ada, 'use_tool', input))).text as string;
    expect(await answer(read)).toContain('no such');
    expect((await put(bob, `on/${nora}`)).status).toBe(403);
    expect((await put(ada, 'on/person:x')).status).toBe(400);
    await put(ada, `on/${nora}`);
    expect((await put(ada, `on/${nora}`)).body.agents).toEqual([home.nora.id]);
    expect(await answer(read)).toContain('Buy paper');

    // Through its team, and no longer once it has left.
    expect((await ada.delete(`${at}/on/${nora}`)).body.agents).toEqual([]);
    const team = (
      await ada.post(`${home.path}/teams`, {
        definition: { name: 'Notes', members: [{ kind: 'agent', id: home.nora.id }] },
      })
    ).body;
    await put(ada, `on/team:${team.id}`);
    expect(await answer(read)).toContain('Buy paper');
    await ada.delete(`${home.path}/teams/${team.id}`);
    expect(await answer(read)).toContain('no such');
    await put(ada, `on/${nora}`);

    // How far: alone, then never, then as usual; a limit on the tool itself is never passed.
    const mode = (reads: string, writes: string) =>
      put(ada, `modes/${home.nora.id}`, { mode: { reads, writes } });
    expect((await put(bob, `modes/${home.nora.id}`, { mode: null })).status).toBe(403);
    expect((await mode('alone', 'often')).status).toBe(400);
    await mode('alone', 'alone');
    expect(await answer(write('By itself'))).toContain('Kept as');
    await patch(ada, body.connection, { rights: { add_note: 'never' } });
    expect(await answer(write('Closed'))).toContain('no such');
    await patch(ada, body.connection, { rights: { add_note: 'alone' } });
    await mode('ask', 'never');
    expect(await answer(write('Closed'))).toContain('no such');
    await say(ada, 'use_tool', read);
    const [ask] = await waiting(ada);
    expect(ask.body.values.tool).toBe('list_notes');
    await ada.post(`${home.path}/requests/${ask.id}`, { do: 'refuse' });
    expect((await put(ada, `modes/${home.nora.id}`, { mode: null })).body.modes).toEqual({});
    expect(there.wrote).toEqual(['By itself']);
    await ada.delete(at);
  });

  test('016. in a trial, a service is read for real, and never written to', async () => {
    const there = await service('open');
    const { body } = await connect(ada, { url: there.url, name: 'Notes' });
    const connection = body.connection;
    // Even what the agent may do alone.
    await patch(ada, connection, { shared: true, rights: { add_note: 'alone' } });
    const use = (tool: string, input: object) =>
      `DO use_tool ${JSON.stringify({ connection, tool, input })}`;
    const made = await ada.post(`${home.path}/attributions`, {
      enabled: false,
      definition: {
        name: 'Note it',
        purpose: [
          'Note it.',
          use('list_notes', {}),
          use('add_note', { text: 'From a trial' }),
          'DO publish_result {"said":"noted"}',
        ].join('\n'),
        holder: { kind: 'agent', id: home.nora.id },
        wake: { start: { on: 'time', every: 'day', hour: 9, zone: 'Europe/Paris' } },
        result: { fact: 'noted', fields: [{ kind: 'text', key: 'said', label: 'Said' }] },
      },
    });
    const path = `${home.path}/attributions/${made.body.id}/trials`;
    expect((await bob.post(path, {})).status).toBe(403);
    const trial = (await ada.post(path, {})).body.case;
    const told = await until(async () => {
      const now = await story(trial);
      return now.facts.some((f: any) => f.name === 'noted') ? now : undefined;
    });
    expect(told.tried).toMatchObject([
      { kind: 'action', asks: false, body: { name: 'use_tool', input: { tool: 'add_note' } } },
    ]);
    expect(told.actions).toEqual([]);
    expect(there.wrote).toEqual([]);
    await ada.delete(`${home.path}/tools/${connection}`);
  });
});
