import { testDatabaseUrl } from '@kete/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('files', () => {
  let world: World;
  let ada: Person;
  let eve: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let other: Awaited<ReturnType<World['company']>>;

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, eve] = await Promise.all([world.person('ada'), world.person('eve')]);
    [home, other] = await Promise.all([world.company(ada), world.company(eve)]);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  const raw = (who: Person | null, path: string) =>
    fetch(world.url + path, { headers: { cookie: who?.jar ?? '' } });

  test('a file belongs to its company: nobody else reads it', async () => {
    const { status, body } = await ada.send(home.path, 'note.txt', 'the secret');
    expect(status).toBe(201);
    const at = `${home.path}/files/${body.id}`;
    expect(await (await raw(ada, at)).text()).toBe('the secret');
    expect((await raw(null, at)).status).toBe(401);
    expect((await raw(eve, at)).status).toBe(404);
    // Through her own company, the file of another does not exist either.
    expect((await raw(eve, `${other.path}/files/${body.id}`)).status).toBe(404);
    const taken = await eve.post(`${other.path}/talks`, {
      with: [{ kind: 'agent', id: other.nora.id }],
      text: 'read it',
      files: [body.id],
    });
    expect(taken.body.error.code).toBe('file_unknown');
  });

  test('a page named as a picture never runs: it is only words, closed to everything', async () => {
    const { body } = await ada.send(home.path, 'photo.png', '<html><script>alert(1)</script>');
    const answer = await raw(ada, `${home.path}/files/${body.id}`);
    expect(answer.headers.get('content-type')).toContain('text/plain');
    expect(answer.headers.get('content-security-policy')).toContain('sandbox');
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
    const zip = await ada.send(home.path, 'a.zip', Uint8Array.of(0x50, 0x4b, 3, 4));
    const taken = await raw(ada, `${home.path}/files/${zip.body.id}`);
    expect(taken.headers.get('content-disposition')).toMatch(/^attachment/);
  });

  test('too large, too many, or sent by a page of someone else: refused', async () => {
    const large = await ada.send(home.path, 'a.bin', new Uint8Array(20 * 2 ** 20 + 1));
    expect([large.status, large.body.error.code]).toEqual([413, 'file_too_large']);
    const many = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text: 'x',
      files: Array.from({ length: 11 }, randomUUID),
    });
    expect(many.body.error.code).toBe('too_many_files');
    const forged = await fetch(`${world.url}${home.path}/files?name=a`, {
      method: 'POST',
      headers: { cookie: ada.jar, 'content-type': 'text/plain' },
      body: 'x',
    });
    expect(forged.status).toBe(403);
  });

  test('a message made of files alone: the agent reads them, answers, and gives a document', async () => {
    const listening = new AbortController();
    const steps: string[] = [];
    const line = await fetch(`${world.url}${home.path}/events`, {
      headers: { cookie: ada.jar },
      signal: listening.signal,
    });
    const heard = (async () => {
      for await (const part of line.body!.pipeThrough(new TextDecoderStream()))
        steps.push(...(part.match(/step:\S+/g) ?? []));
    })().catch(() => {});
    const { body: file } = await ada.send(home.path, 'prices.csv', 'item,price\ntable,480');
    const talk = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      files: [file.id],
    });
    expect(talk.body.title).toBe('prices.csv');
    await world.machine(ada);
    const story = await until(async () => {
      const { body } = await ada.get(`${home.path}/cases/${talk.body.id}`);
      return body.messages.length === 2 && body;
    });
    expect(story.messages[1].text).toContain('table,480');
    const [given, made] = story.files;
    expect(given.on).toContainEqual({ kind: 'message', id: story.messages[0].id });
    expect(made).toMatchObject({ name: 'Summary.md', type: 'text/markdown' });
    expect(made.on).toContainEqual({ kind: 'run', id: story.messages[1].run });
    expect(steps).toContain(`step:${talk.body.id}:read_file`);
    listening.abort();
    await heard;
  });

  test('an agent reads the files of its matter and its own, never those of another matter', async () => {
    const { tools, work, files } = world.engine;
    const { inSpace } = await import('@kete/core');
    const alone = await ada.send(home.path, 'elsewhere.txt', 'not for Nora');
    const own = await fetch(
      `${world.url}${home.path}/files?name=guide.txt&on=agent:${home.nora.id}`,
      {
        method: 'POST',
        headers: { cookie: ada.jar, 'content-type': 'application/octet-stream' },
        body: 'the guide',
      },
    ).then((r) => r.json() as Promise<{ id: string }>);
    await inSpace(world.db, home.id, async (tx) => {
      const by = { kind: 'person', id: ada.id } as const;
      const held = await work.open(tx, { by, with: [{ kind: 'agent', id: home.nora.id }] });
      const agent = await work.agent(tx, home.nora.id);
      const now = {
        case: held,
        access: { level: 'manage' },
        run: { case: held.id, id: randomUUID() },
        agent,
        attribution: null,
        teams: [],
        skills: [],
        closed: new Set(),
      } as never;
      const ask = (file: string) => tools.call(tx, now, 'read_file', { file });
      expect(await ask(alone.body.id)).toMatchObject({ refused: true });
      expect((await ask(own.id)).text).toBe('the guide');
      const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1);
      const seen = await files.add(tx, { name: 'p.png', bytes: png, actor: by });
      await files.attach(tx, [seen.id], [{ kind: 'case', id: held.id }]);
      expect((await ask(seen.id)).images).toEqual([
        { type: 'image/png', data: Buffer.from(png).toString('base64') },
      ]);
    });
    // Taken away from the agent, it is gone.
    expect((await ada.delete(`${home.path}/files/${own.id}?on=agent:${home.nora.id}`)).status).toBe(
      204,
    );
    expect((await ada.get(`${home.path}/files?on=agent:${home.nora.id}`)).body).toEqual([]);
  });

  test('what went by in the conversations is found in one place, with the way back', async () => {
    const file = await ada.send(home.path, 'bilan.csv', 'a;b');
    const talk = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text: 'see https://example.org/page',
      files: [file.body.id],
    });
    const found = (await ada.get(`${home.path}/files?group=table&q=bilan&by=${ada.id}`)).body;
    expect(found).toEqual([
      expect.objectContaining({
        name: 'bilan.csv',
        case: expect.objectContaining({ id: talk.body.id, kind: 'talk' }),
      }),
    ]);
    const links = (await ada.get(`${home.path}/links?q=example.org`)).body;
    expect(links).toEqual([expect.objectContaining({ case: talk.body.id, caseKind: 'talk' })]);
    expect((await eve.get(`${home.path}/files`)).status).toBe(404);
    expect((await eve.get(`${other.path}/links`)).body).toEqual([]);
    expect((await ada.get(`${home.path}/files?group=secret`)).status).toBe(400);
  });
});
