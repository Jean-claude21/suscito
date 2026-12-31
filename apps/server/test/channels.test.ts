import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('channels and threads, through the door', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let at: string;
  let nora: string;
  let team: string;
  const code = (r: { body: { error?: { code: string } } }) => r.body.error?.code;
  const invited = async (who: Person, role: string) => {
    const { link } = (await ada.post(`${at}/members`, { email: who.email, role })).body;
    await who.post('/v1/join', { token: new URL(link as string).searchParams.get('token') });
  };
  const story = async (who: Person, talk: string) => (await who.get(`${at}/cases/${talk}`)).body;

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    bob = await world.person('bob');
    eve = await world.person('eve');
    const home = await world.company(ada);
    at = home.path;
    nora = home.nora.id;
    await invited(bob, 'member');
    await world.machine(ada);
    const members = [
      { kind: 'person', id: ada.id },
      { kind: 'person', id: bob.id },
      { kind: 'agent', id: nora },
    ];
    team = (await ada.post(`${at}/teams`, { definition: { name: 'Shop', members } })).body.id;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('1 and 2. a channel is for its team; a private one is unknown to who manages', async () => {
    const made = await bob.post(`${at}/channels`, { kind: 'talk', name: 'Aubry', team });
    expect(made.status).toBe(201);
    expect((await story(ada, made.body.id)).case).toMatchObject({
      channel: 'talk',
      title: 'Aubry',
    });
    const pay = await bob.post(`${at}/channels`, { kind: 'private', name: 'Pay' });
    expect((await ada.get(`${at}/cases/${pay.body.id}`)).status).toBe(404);
    expect((await ada.post(`${at}/channels/${pay.body.id}`, { name: 'x' })).status).toBe(404);
    const list = (await ada.get(`${at}/cases?kind=talk`)).body as { id: string }[];
    expect(list.map((c) => c.id)).not.toContain(pay.body.id);
    const foreign = [{ kind: 'person', id: eve.id }];
    expect(
      code(await bob.post(`${at}/channels`, { kind: 'private', name: 'X', members: foreign })),
    ).toBe('bad_holder');
  });

  test('3. announcements: opened by who manages, read by whoever arrives, written by a few', async () => {
    expect((await bob.post(`${at}/channels`, { kind: 'news', name: 'News' })).status).toBe(403);
    const { id } = (await ada.post(`${at}/channels`, { kind: 'news', name: 'News' })).body;
    await invited(eve, 'member');
    const said = (await ada.post(`${at}/cases/${id}/say`, { text: '@Nora hello all' })).body;
    expect((await story(eve, id)).messages).toHaveLength(1);
    expect(code(await eve.post(`${at}/cases/${id}/say`, { text: 'hi' }))).toBe('cannot_publish');
    expect((await eve.post(`${at}/channels/${id}`, { name: 'Mine' })).status).toBe(403);
    expect((await eve.post(`${at}/cases/${id}`, { state: 'closed' })).status).toBe(403);
    const on = `${at}/cases/${id}/messages/${said.id}`;
    expect((await eve.put(`${on}/pin`, { on: true })).status).toBe(403);
    expect((await eve.put(`${on}/sign`, { sign: '👀', on: true })).status).toBe(204);
    expect(
      (await eve.post(`${at}/cases/${id}/say`, { text: 'When?', thread: said.id })).status,
    ).toBe(201);
    const now = await story(ada, id);
    expect(now.runs).toEqual([]);
    expect(now.messages[0]).toMatchObject({
      marks: [{ id: eve.id, value: '👀' }],
      replies: { n: 1 },
    });
  });

  test('4 and 5. the talk of a project; an agent answers in the thread it is called in', async () => {
    const definition = {
      name: 'Fair',
      objective: { text: 'Meet people' },
      members: [
        { kind: 'person', id: ada.id },
        { kind: 'agent', id: nora },
      ],
    };
    const project = (await ada.post(`${at}/projects`, { definition })).body.id;
    const talk = (await ada.post(`${at}/talks`, { project, text: 'The stand' })).body.id;
    const { projects } = (await ada.get(`${at}/work`)).body;
    expect(projects.find((p: { id: string }) => p.id === project).talk).toBe(talk);
    const root = (await story(ada, talk)).messages[0].id;
    await ada.post(`${at}/cases/${talk}/say`, { text: '@Nora hello', thread: root });
    const inThread = () => ada.get(`${at}/cases/${talk}/messages/${root}/thread`);
    const answer = await until(async () => (await inThread()).body.messages[2]);
    expect(answer).toMatchObject({ actor: { kind: 'agent', id: nora }, thread: root });
    const main = await story(ada, talk);
    expect(main.messages.map((m: { text: string }) => m.text)).toEqual(['The stand']);
    expect(main.messages[0].replies).toMatchObject({ n: 2, seen: expect.any(Number) });
    expect((await bob.get(`${at}/cases/${talk}/messages/${root}/thread`)).status).toBe(404);
    expect((await ada.post(`${at}/cases/${talk}/messages/${root}/seen`)).status).toBe(204);
  });

  test('8 and 9. a vote, and what was said found by who may read it', async () => {
    const { id } = (await ada.post(`${at}/channels`, { kind: 'talk', name: 'Days', team })).body;
    const vote = { question: 'Quel jour à l’atelier ?', options: ['Lundi', 'Mardi'] };
    const { id: message } = (await ada.post(`${at}/cases/${id}/say`, { vote })).body;
    const on = `${at}/cases/${id}/messages/${message}`;
    expect((await bob.put(`${on}/voice`, { option: '2' })).status).toBe(204);
    expect((await bob.put(`${on}/decision`, { option: '2' })).status).toBe(403);
    expect((await ada.put(`${on}/decision`, { option: '2' })).status).toBe(204);
    expect(code(await bob.put(`${on}/voice`, { option: '1' }))).toBe('vote_over');
    const said = await bob.get(`${at}/said?text=${encodeURIComponent('ATELIER')}`);
    expect(said.body).toMatchObject({ found: [{ id: message }], talks: [{ id, title: 'Days' }] });
    expect((await eve.get(`${at}/said?text=atelier`)).body.found).toEqual([]);
  });
});
