import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fakeReader } from './reader.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('who answers', () => {
  const { reader, state } = fakeReader();
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let machine: Awaited<ReturnType<World['machine']>>;
  let max: string;
  let talk: string;
  beforeAll(async () => {
    world = await createWorld(url!, undefined, { reader });
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    machine = await world.machine(ada);
    max = (await ada.post(`${home.path}/agents`, { definition: { name: 'Max', role: 'Drawings' } }))
      .body.id;
    talk = (
      await ada.post(`${home.path}/talks`, {
        with: [
          { kind: 'person', id: bob.id },
          { kind: 'agent', id: home.nora.id },
          { kind: 'agent', id: max },
        ],
        group: true,
      })
    ).body.id;
  });
  afterAll(async () => {
    await machine?.stop();
    await world?.stop();
  });
  const at = () => `${home.path}/cases/${talk}`;
  const story = async () => (await ada.get(at())).body;
  const said = async (text: string) => (await ada.post(`${at()}/say`, { text })).body.id;
  const routeOf = async (id: string) =>
    (await story()).messages.find((m: { id: string }) => m.id === id).route;
  const settled = async (id: string) => {
    await until(async () => (await routeOf(id)).state !== 'reading');
    await until(async () =>
      (await story()).runs.every((r: { state: string }) => !['ready', 'running'].includes(r.state)),
    );
    return routeOf(id);
  };

  test('one agent wakes, says why, and nobody for a hello', async () => {
    const id = await said('for: drawings, a lamp');
    expect((await settled(id)).state).toBe('called');
    const { runs, messages } = await story();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ agent: max, because: { kind: 'job', name: 'Drawings' } });
    expect(messages.at(-1)).toMatchObject({ actor: { id: max }, run: runs[0].id });
    expect(await settled(await said('hello Bob'))).toEqual({ state: 'quiet', who: [] });
    expect((await story()).runs).toHaveLength(1);
    expect(world.errors).toEqual([]);
  });

  test('a person of the talk chooses who answers, and who the agent of the group is', async () => {
    const quiet = (await story()).messages.at(-1).id;
    const choose = (who: Person, agent: string) =>
      who.post(`${at()}/messages/${quiet}/choose`, { agent });
    const eve = await world.person('eve');
    await world.join(home.path, ada, eve, 'admin');
    expect((await choose(eve, max)).status).toBe(404);
    expect((await ada.post(`${at()}/lead`, { lead: bob.id })).status).toBe(404);
    expect((await ada.post(`${at()}/lead`, { lead: max })).status).toBe(204);
    expect((await story()).case.lead).toBe(max);
    expect((await choose(bob, max)).status).toBe(204);
    expect((await choose(bob, max)).status).toBe(409);
    await settled(quiet);
    expect((await story()).runs).toHaveLength(2);
  });

  test('the service is down: the agent of the group receives it all the same', async () => {
    state.down = true;
    expect(await settled(await said('Is it ready?'))).toEqual({ state: 'called', who: [] });
    expect((await story()).runs.at(-1)).toMatchObject({
      agent: max,
      must: false,
      because: { kind: 'group' },
    });
    expect(world.errors.splice(0).join()).toContain('a message was not sorted');
    state.down = false;
    // Alone with an agent, or named: nothing is read by anyone else.
    const before = state.read;
    await said('@Nora you there?');
    await ada.post(`${home.path}/talks`, { with: [{ kind: 'agent', id: max }], text: 'Hi' });
    await ada.post(`${home.path}/talks`, { with: [{ kind: 'person', id: bob.id }], text: 'Hi' });
    expect(state.read).toBe(before);
    await until(async () => (await story()).messages.at(-1).actor.id === home.nora.id);
  });
});
