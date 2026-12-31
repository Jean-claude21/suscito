import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('teams', () => {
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

  test('its documents are read by its agents, by no other, and go with it', async () => {
    const team = await ada.post(`${home.path}/teams`, {
      definition: { name: 'Words', members: [{ kind: 'agent', id: home.nora.id }] },
    });
    expect(team.status).toBe(200);
    const sent = await fetch(
      `${world.url}${home.path}/files?name=tone.txt&on=team:${team.body.id}`,
      {
        method: 'POST',
        headers: { cookie: ada.jar, 'content-type': 'application/octet-stream' },
        body: 'plain words only',
      },
    );
    const file = (await sent.json()) as { id: string };
    expect(sent.status).toBe(201);
    await world.machine(ada);
    const { agents } = (await ada.get(`${home.path}/work`)).body;
    const paul = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Paul');
    const answer = async (agent: string) => {
      const talk = await ada.post(`${home.path}/talks`, {
        with: [{ kind: 'agent', id: agent }],
        text: 'hello',
      });
      return until(async () => {
        const { messages } = (await ada.get(`${home.path}/cases/${talk.body.id}`)).body;
        return messages.length > 1 && (messages.at(-1).text as string);
      });
    };
    expect(await answer(home.nora.id)).toContain('plain words only');
    expect(await answer(paul.id)).toContain('You said: hello');

    // What she wrote is found again, with the matter it belongs to.
    const made = (await ada.get(`${home.path}/files?by=${home.nora.id}`)).body;
    expect(made.map((f: { name: string }) => f.name)).toEqual(['Summary.md']);
    expect(made[0].on).toContainEqual(expect.objectContaining({ kind: 'case' }));
    const talks = (await ada.get(`${home.path}/cases?kind=talk&agents=${home.nora.id}`)).body;
    expect(talks).toHaveLength(1);

    expect((await ada.delete(`${home.path}/teams/${team.body.id}`)).status).toBe(204);
    expect((await ada.get(`${home.path}/files/${file.id}`)).status).toBe(404);
  });

  test('only who manages makes one, with people of the company', async () => {
    const foreign = await ada.post(`${home.path}/teams`, {
      definition: { name: 'Mixed', members: [{ kind: 'person', id: eve.id }] },
    });
    expect(foreign.body.error.code).toBe('bad_holder');
    const taken = await ada.post(`${home.path}/teams`, {
      definition: { name: 'Mixed', members: [{ kind: 'agent', id: other.nora.id }] },
    });
    expect(taken.body.error.code).toBe('agent_unknown');
    const link = (await ada.post(`${home.path}/members`, { email: eve.email, role: 'member' })).body
      .link as string;
    await eve.post('/v1/join', { token: new URL(link).searchParams.get('token') });
    const mixed = await ada.post(`${home.path}/teams`, {
      definition: { name: 'Mixed', members: [{ kind: 'person', id: eve.id }] },
    });
    expect(mixed.status).toBe(200);
    const denied = await eve.post(`${home.path}/teams`, { definition: { name: 'Mine' } });
    expect(denied.status).toBe(403);
    // Who leaves the company is in none of its teams.
    await ada.delete(`${home.path}/members/${eve.id}`);
    const { teams } = (await ada.get(`${home.path}/work`)).body;
    expect(teams.at(-1).definition.members).toEqual([]);
  });
});
