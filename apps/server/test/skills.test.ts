import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { testDatabaseUrl } from '@kete/testing';
import { zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
const bytes = (text: string) => new TextEncoder().encode(text);
const METHOD =
  '---\nname: greet\ndescription: When someone new writes.\n---\nSay hello as in `more/words.txt`.';
const FOLDER = zipSync({
  'greet/SKILL.md': bytes(METHOD),
  'greet/more/words.txt': bytes('good day'),
  'greet/run.py': bytes('print(1)'),
});

describe.skipIf(!url)('skills', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let other: Awaited<ReturnType<World['company']>>;
  let paul: string;
  const elsewhere = createServer((asked, answer) => {
    if (asked.url === '/greet.md') return void answer.end(METHOD);
    if (asked.url === '/greet.zip') return void answer.end(FOLDER);
    answer.writeHead(404).end();
  });
  let there: string;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const agent = async (name: string) =>
    (await ada.get(`${home.path}/work`)).body.agents.find((a: any) => a.definition.name === name);
  const readFile = async (
    who: Person,
    name: string,
    body: Uint8Array<ArrayBuffer>,
    path = home.path,
  ) => {
    const answer = await fetch(`${world.url}${path}/skills/read?${new URLSearchParams({ name })}`, {
      method: 'POST',
      headers: { cookie: who.jar, 'content-type': 'application/octet-stream' },
      body: body,
    });
    return { status: answer.status, body: (await answer.json()) as any };
  };
  const said = async (agent: string, text: string) => {
    const talk = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: agent }],
      text,
    });
    return until(async () => {
      const { messages } = (await ada.get(`${home.path}/cases/${talk.body.id}`)).body;
      return messages.length > 1 && (messages.at(-1).text as string);
    });
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all(['ada', 'bob', 'eve'].map((n) => world.person(n)) as any);
    [home, other] = await Promise.all([world.company(ada), world.company(eve)]);
    await world.join(home.path, ada, bob, 'member');
    paul = (await agent('Paul')).id;
    await world.machine(ada);
    await new Promise<void>((ok) => elsewhere.listen(0, '127.0.0.1', ok));
    there = `http://127.0.0.1:${(elsewhere.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    elsewhere.close();
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('a file, an archive and a link say the same; nothing is given before one agrees', async () => {
    const [text, folder, link, far] = await Promise.all([
      readFile(ada, 'greet.md', bytes(METHOD)),
      readFile(ada, 'greet.zip', FOLDER),
      ada.post(`${home.path}/skills/link`, { link: `${there}/greet.md` }),
      ada.post(`${home.path}/skills/link`, { link: `${there}/greet.zip` }),
    ]);
    for (const { status, body } of [text, folder, link, far]) {
      expect(status).toBe(200);
      expect(body).toMatchObject({
        name: 'Greet',
        about: 'When someone new writes.',
        text: 'Say hello as in `more/words.txt`.',
      });
    }
    expect(text.body.documents).toEqual([]);
    for (const { body } of [folder, far])
      expect(body.documents.map((d: any) => [d.name, d.program])).toEqual([
        ['more/words.txt', false],
        ['run.py', true],
      ]);
    expect((await ada.get(`${home.path}/skills`)).body).toEqual([]);
    expect(code(await ada.post(`${home.path}/skills/link`, { link: `${there}/none.md` }))).toEqual([
      422,
      'link_closed',
    ]);
    expect(code(await readFile(ada, 'a.pdf', bytes('%PDF')))).toEqual([422, 'skill_not_there']);
  });

  test('given to an agent, it opens it and reads its documents; no other does', async () => {
    const { body: read } = await readFile(ada, 'greet.zip', FOLDER);
    const { documents, ...skill } = read;
    const made = await ada.post(`${home.path}/skills`, {
      ...skill,
      documents: documents.map((d: any) => d.id),
      to: `agent:${home.nora.id}`,
    });
    expect(made.status).toBe(200);
    const whole = (await ada.get(`${home.path}/skills/${made.body.id}`)).body;
    expect(whole.documents.map((d: any) => d.name)).toEqual(['more/words.txt', 'run.py']);
    const opened = await said(home.nora.id, 'USE open_skill {"skill":"Greet"}');
    expect(opened).toContain('Say hello as in');
    const file = /more\/words\.txt: (\S+)/.exec(opened)![1]!;
    expect(await said(home.nora.id, `USE read_file {"file":"${file}"}`)).toContain('good day');
    expect(await said(paul, `USE read_file {"file":"${file}"}`)).toContain('no such file');
    expect(await said(paul, 'USE open_skill {"skill":"Greet"}')).toContain('no such tool');
    // To everyone, then to nobody: still in the company, until it is deleted.
    const at = `${home.path}/skills/${made.body.id}`;
    expect((await ada.put(`${at}/on/everyone`)).status).toBe(204);
    expect(await said(paul, 'USE open_skill {"skill":"Greet"}')).toContain('Say hello as in');
    await ada.delete(`${at}/on/everyone`);
    expect((await ada.delete(`${at}/on/agent:${home.nora.id}`)).status).toBe(204);
    expect((await agent('Nora')).definition.skills).toEqual([]);
    expect((await ada.get(`${home.path}/skills`)).body).toHaveLength(1);
    expect((await ada.delete(at)).status).toBe(204);
    expect((await ada.get(`${home.path}/files/${file}`)).status).toBe(404);
  });

  test('who leads a team keeps what only it knows; others read; elsewhere there is nothing', async () => {
    const team = async (name: string, lead: string | null) =>
      (
        await ada.post(`${home.path}/teams`, {
          definition: { name, lead, members: [{ kind: 'person', id: bob.id }] },
        })
      ).body.id as string;
    const text = { name: 'Tone', text: 'Softly.' };
    expect(code(await readFile(bob, 'greet.md', bytes(METHOD)))).toEqual([403, 'not_allowed']);
    const [his, hers] = [await team('His', bob.id), await team('Hers', null)];
    expect((await readFile(bob, 'greet.md', bytes(METHOD))).status).toBe(200);
    const made = await bob.post(`${home.path}/skills`, { ...text, to: `team:${his}` });
    expect(made.status).toBe(200);
    const at = `${home.path}/skills/${made.body.id}`;
    for (const to of [`team:${hers}`, `agent:${paul}`, 'everyone'])
      expect(code(await bob.put(`${at}/on/${to}`))).toEqual([403, 'not_allowed']);
    expect(
      (await bob.post(`${home.path}/skills`, { ...text, id: made.body.id, text: 'Low.' })).status,
    ).toBe(200);
    const joined = await bob.send(home.path, 'a.txt', 'x', `skill:${made.body.id}`);
    expect(joined.status).toBe(201);
    // Another team follows it too: he only reads it, and may still take it back from his own.
    await ada.put(`${at}/on/team:${hers}`);
    expect(code(await bob.post(`${home.path}/skills`, { ...text, id: made.body.id }))).toEqual([
      403,
      'not_allowed',
    ]);
    expect(code(await bob.delete(at))).toEqual([403, 'not_allowed']);
    expect((await bob.get(at)).body.text).toBe('Low.');
    expect((await bob.delete(`${at}/on/team:${his}`)).status).toBe(204);
    expect(code(await eve.get(`${other.path}/skills/${made.body.id}`))).toEqual([
      404,
      'skill_unknown',
    ]);
    expect((await eve.get(at)).status).toBe(404);
    expect(code(await ada.post(`${home.path}/skills`, { ...text, to: `team:${hers}` }))).toEqual([
      409,
      'skill_name_taken',
    ]);
    expect((await ada.put(`${home.path}/skills/${randomUUID()}/on/everyone`)).status).toBe(404);
  });

  test('an application takes its skills along, one made before skills stood alone too', async () => {
    const skill = await ada.post(`${home.path}/skills`, {
      name: 'Count',
      about: 'For sums.',
      text: 'One by one.',
      to: `agent:${paul}`,
    });
    const { file, look } = (
      await ada.post(`${home.path}/apps/pack`, { name: 'Sums', agents: [paul] })
    ).body;
    expect(look.skills).toEqual(['Count']);
    expect(file.skills[0]).toMatchObject({
      name: 'Count',
      about: 'For sums.',
      text: 'One by one.',
    });
    expect(file.skills[0].id).not.toBe(skill.body.id);
    expect(file.agents[0].definition.skills).toEqual([file.skills[0].id]);
    const app = await eve.post(`${other.path}/apps`, { file });
    expect(app.status).toBe(201);
    const [theirs] = (await eve.get(`${other.path}/skills`)).body;
    expect(theirs).toMatchObject({ name: 'Count', start: 'One by one.' });

    const rest = { ...file, skills: undefined };
    const old = {
      ...rest,
      agents: file.agents.map((a: any) => ({
        ...a,
        definition: { ...a.definition, skills: [{ name: 'Count', text: 'By ten.' }] },
      })),
    };
    expect((await eve.post(`${other.path}/apps`, { file: old })).status).toBe(201);
    const all = (await eve.get(`${other.path}/skills`)).body;
    expect(all.map((s: any) => [s.name, s.start])).toEqual([
      ['Count', 'One by one.'],
      ['Count 2', 'By ten.'],
    ]);

    // Given to someone else since, it stays when the application goes.
    await eve.put(`${other.path}/skills/${theirs.id}/on/agent:${other.nora.id}`);
    const gone = (await eve.delete(`${other.path}/apps/${app.body.id}`)).body;
    expect(gone.stay).toContainEqual(
      expect.objectContaining({ kind: 'skill', why: 'skill_given' }),
    );
  });
});
