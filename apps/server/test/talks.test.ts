import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('talks', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const person = (p: Person) => ({ kind: 'person', id: p.id }) as const;
  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all([
      world.person('ada'),
      world.person('bob'),
      world.person('eve'),
    ]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.join(home.path, ada, eve, 'admin');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('what an agent writes is seen as it comes, by those of the talk alone, then said once', async () => {
    const machine = await world.machine(ada);
    const heard = async (p: Person) => {
      const stop = new AbortController();
      const line = await fetch(`${world.url}${home.path}/events`, {
        headers: { cookie: p.jar },
        signal: stop.signal,
      });
      const seen: string[] = [];
      void (async () => {
        for await (const part of line.body!.pipeThrough(new TextDecoderStream()))
          seen.push(...part.split('\n').filter((l) => l.startsWith('data: saying:')));
      })().catch(() => {});
      return { seen, stop: () => stop.abort() };
    };
    const [hers, his] = [await heard(ada), await heard(eve)];
    const said = 'one two: three four five six';
    const { id } = (
      await ada.post(`${home.path}/talks`, {
        with: [{ kind: 'agent', id: home.nora.id }],
        text: `SLOW ${said}`,
      })
    ).body;
    const words = async () => (await ada.get(`${home.path}/cases/${id}`)).body.messages;
    await until(async () => (await words()).length === 2);
    expect((await words())[1].text).toBe(said);
    expect(hers.seen.length).toBeGreaterThan(1);
    // Each time the whole of it, so that none is needed to read the next.
    for (const line of hers.seen) {
      const [, at, , ...text] = line.slice(6).split(':');
      expect(at).toBe(id);
      expect(said.startsWith(text.join(':').trim())).toBe(true);
    }
    expect(his.seen).toEqual([]);
    hers.stop();
    his.stop();
    await machine.stop();
  });

  test('each pass is in the review of the agent; a private talk keeps its name', async () => {
    const machine = await world.machine(ada);
    const read = async (p: Person) =>
      (await p.get(`${home.path}/review?days=7&zone=Europe/Paris&agent=${home.nora.id}`)).body[0];
    const before = (await read(ada))?.passes ?? 0;
    await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text: 'Hello',
    });
    await until(async () => (await read(ada))?.passes === before + 1);
    // The program says what it consumed, and the machine which program it was.
    const { tokens, counted, failed } = await read(ada);
    expect([tokens, counted, failed]).toEqual([1200 * counted, before + 1, 0]);
    // Made to fail: who is not in the talk learns that it failed, not in what.
    await inSystem(world.db, (tx) =>
      tx.query(`update passes set how = 'failed', problem = 'agent_error' where agent_id = $1`, [
        home.nora.id,
      ]),
    );
    expect((await read(ada)).failures[0].title).toEqual(expect.any(String));
    expect((await read(eve)).failures[0]).toMatchObject({ case: null, title: null });
    expect((await ada.get(`${home.path}/review?zone=Nowhere`)).status).toBe(400);
    await machine.stop();
  });

  test('two people have one talk; even who manages the company sees nothing of it', async () => {
    const file = (await ada.send(home.path, 'pay.txt', 'a secret')).body.id as string;
    const talk = await ada.post(`${home.path}/talks`, {
      with: [person(bob)],
      text: 'See https://pay.example.org',
      files: [file],
    });
    expect(talk.status).toBe(201);
    const { id } = talk.body;
    const back = await bob.post(`${home.path}/talks`, { with: [person(ada)] });
    expect(back.body.id).toBe(id);

    const seenBy = async (p: Person) => {
      const get = async (path: string) => (await p.get(home.path + path)).body;
      return {
        talks: (await get('/cases?kind=talk')).length,
        files: (await get('/files')).length,
        links: (await get('/links')).length,
        story: (await p.get(`${home.path}/cases/${id}`)).status,
        bytes: (await p.get(`${home.path}/files/${file}`)).status,
        on: (await get(`/files?on=case:${id}`)).length,
      };
    };
    expect(await seenBy(bob)).toEqual({
      talks: 1,
      files: 1,
      links: 1,
      story: 200,
      bytes: 200,
      on: 1,
    });
    expect(await seenBy(eve)).toEqual({
      talks: 0,
      files: 0,
      links: 0,
      story: 404,
      bytes: 404,
      on: 0,
    });
    for (const [path, body] of [
      ['say', { text: 'x' }],
      ['members', { members: [person(eve)] }],
      ['leave', {}],
      ['', { title: 'mine' }],
    ] as const)
      expect((await eve.post(`${home.path}/cases/${id}${path && `/${path}`}`, body)).status).toBe(
        404,
      );
    // A file of theirs cannot be brought elsewhere to be read.
    expect(
      (await eve.post(`${home.path}/talks`, { with: [person(ada)], text: 'x', files: [file] }))
        .status,
    ).toBe(404);

    const list = (await bob.get(`${home.path}/cases?kind=talk&mine=1`)).body;
    expect(list[0]).toMatchObject({
      id,
      unread: 1,
      last: { text: expect.stringContaining('See') },
    });
    await bob.post(`${home.path}/cases/${id}/seen`, {});
    expect((await bob.get(`${home.path}/cases?kind=talk&mine=1`)).body[0].unread).toBe(0);
  });

  test('an agent of a group knows who speaks, by their names', async () => {
    await world.machine(ada);
    const nora = { kind: 'agent', id: home.nora.id };
    const talk = await ada.post(`${home.path}/talks`, { with: [person(bob), nora], title: 'Plan' });
    expect(talk.body).toMatchObject({ title: 'Plan', private: true, agent: null });
    const at = `${home.path}/cases/${talk.body.id}`;
    expect((await bob.post(`${at}/say`, { text: '@Nora hello' })).status).toBe(201);
    const answer = await until(async () => {
      const { messages } = (await bob.get(at)).body;
      return messages.length > 1 && (messages[1].text as string);
    });
    expect(answer).toContain('You said: @Nora hello');
    await bob.post(`${at}/leave`, {});
    expect((await bob.get(at)).status).toBe(404);
    expect(
      (await ada.post(`${at}/members`, { members: [{ kind: 'person', id: 'nobody' }] })).status,
    ).toBe(400);
  });
});
