 
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('a limit for the month', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const zone = 'Europe/Paris';
  const caps = async () => (await bob.get(`${home.path}/caps?zone=${zone}`)).body;
  const put = (who: Person, works: number | null, agent: string | null = null) =>
    who.put(`${home.path}/caps`, { zone, caps: [{ agent, works }] });
  const talk = async (text: string) => {
    const made = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text,
    });
    return (await ada.get(`${home.path}/cases/${made.body.id}`)).body;
  };
  const runOf = async (id: string) =>
    (await ada.get(`${home.path}/cases/${id}`)).body.runs.at(-1)?.state;

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.machine(ada);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('only who manages sets it; reached, it is told once, and what waits goes on when raised', async () => {
    expect((await put(bob, 1)).status).toBe(403);
    expect((await put(ada, 1)).body.caps[0]).toMatchObject({ agent: null, works: 1, used: 0 });
    const first = await talk('One');
    await until(async () => (await runOf(first.case.id)) === 'done');
    await until(async () => (await caps()).caps[0].used === 1);
    const second = await talk('Two');
    expect(await runOf(second.case.id)).toBe('ready');
    expect(await caps()).toMatchObject({ held: 1 });
    expect((await bob.get(`${home.path}/work`)).body.capped).toContain(home.nora.id);
    // Said to who manages, once.
    await world.engine.settle();
    const mails = world.sent.filter((m) => m.to === ada.email && /limit|plafond/.test(m.subject));
    expect(mails.length).toBe(1);
    // Raised: nobody has to ask again.
    expect((await put(ada, 5)).status).toBe(200);
    await until(async () => (await runOf(second.case.id)) === 'done');
    expect((await bob.get(`${home.path}/work`)).body.capped).toEqual([]);
    const lines = JSON.stringify((await ada.get(`${home.path}/history`)).body);
    expect(lines).toContain('"caps"');
  });
});
