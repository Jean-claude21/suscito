/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('briefings', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let model: string;
  const time = { on: 'time', every: 'day', hour: 8, days: [], zone: 'Europe/Paris' };
  const mine = async (who = ada) => (await who.get(`${home.path}/briefings`)).body as any[];
  const story = async (id: string) => (await ada.get(`${home.path}/cases/${id}`)).body;
  const later = (sql: string) => inSystem(world.db, (tx) => tx.query(sql));
  const record = (title: string) =>
    ada.post(`${home.path}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title } }],
    });
  const set = (definition: object = { time }) =>
    ada.put(`${home.path}/briefings/${home.nora.id}`, definition);
  /** The hour comes, and the server looks at its clock. */
  const hour = async () => {
    await later(`update briefings set at = now() - interval '1 second'`);
    await world.engine.start();
  };
  const looks = (talk: string) =>
    until(async () => {
      const [b] = await mine();
      const told = await story(talk);
      return !b.looking && b.looked && told;
    });
  const points = (told: any) => told.messages.findLast((m: any) => m.piece)?.piece.points as any[];

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    bob = await world.person('bob');
    home = await world.company(ada);
    model = (await ada.get(`${home.path}/models`)).body[0].id;
    await world.join(home.path, ada, bob, 'member');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('is set by a person, for them alone', async () => {
    expect((await set({ time: { ...time, every: 'week' } })).status).toBe(400);
    const { status, body } = await set({ time, about: 'What is late' });
    expect(status).toBe(200);
    const again = await set({ time: { ...time, hour: 9 }, about: '' });
    expect(again.body).toMatchObject({ id: body.id, talk: body.talk });
    expect(await mine()).toHaveLength(1);
    expect(await mine(bob)).toEqual([]);
    expect((await story(body.talk)).case).toMatchObject({ title: 'Briefing', private: true });
    const other = await bob.post(`${home.path}/briefings/${home.nora.id}/now`, {});
    expect(other.status).toBe(404);
  });

  test('several hours missed make one, that tells of all that moved', async () => {
    const [{ talk }] = await mine();
    await record('Zoe');
    // Nobody can think yet: the machine is away.
    for (let i = 0; i < 3; i++) await hour();
    await until(async () => (await mine())[0].looking === 'ready');
    expect((await story(talk)).runs).toHaveLength(1);
    await record('Yan');
    const secret = await ada.post(`${home.path}/talks`, {
      with: [{ kind: 'person', id: bob.id }],
      text: 'Between us only',
    });
    expect(secret.status).toBe(201);
    await world.machine(ada);
    const told = await looks(talk);
    expect(points(told).map((p) => p.label)).toEqual(['Person: Yan', 'Person: Zoe']);
    expect(JSON.stringify(told)).not.toContain('Between us');
    expect(told.messages.at(-1).text).toBe('Told: true. Judged: never.');
    expect(told.runs).toHaveLength(1);
    const mail = await until(async () =>
      world.sent.find((m) => m.subject.includes('your briefing is ready')),
    );
    expect(mail).toMatchObject({ to: ada.email });
    expect(mail.text).toContain(`/talks/${talk}`);
    expect((await mine())[0]).toMatchObject({ spoke: true });
    expect((await mine())[0].last.length).toBeGreaterThan(0);
  });

  test('nothing new: it looks, and says nothing', async () => {
    const [{ talk, looked }] = await mine();
    const said = (await story(talk)).messages.length;
    const sent = world.sent.length;
    await hour();
    await until(async () => (await mine())[0].looked !== looked);
    expect((await mine())[0]).toMatchObject({ spoke: false, looking: null });
    expect((await story(talk)).messages).toHaveLength(said);
    expect(world.sent).toHaveLength(sent);
    // What was said before is still the last thing said.
    expect((await mine())[0].last.length).toBeGreaterThan(0);
  });

  test('what the person thought of it is told to the agent', async () => {
    const [{ talk, looked, last }] = await mine();
    const judge = (message: string, useful: boolean | null, who = ada) =>
      who.post(`${home.path}/cases/${talk}/judge`, { message, useful });
    expect((await judge(last.at(-1).id, true, bob)).status).toBe(404);
    expect((await judge(last.at(-1).id, true)).status).toBe(204);
    expect((await judge(last.at(-1).id, null)).status).toBe(204);
    expect((await judge(last.at(-1).id, false)).status).toBe(204);
    await record('Xia');
    expect((await ada.post(`${home.path}/briefings/${home.nora.id}/now`, {})).status).toBe(202);
    await until(async () => (await mine())[0].looked !== looked);
    const told = await story(talk);
    expect(points(told).map((p) => p.label)).toEqual(['Person: Xia']);
    expect(told.messages.at(-1).text).toContain('Judged: not useful.');
    // A thing one said oneself is not judged.
    await ada.post(`${home.path}/cases/${talk}/say`, { text: 'Thanks' });
    const own = (await story(talk)).messages.find((m: any) => m.text === 'Thanks');
    expect((await judge(own.id, true)).status).toBe(404);
  });

  test('is set and stopped with words, and goes with its agent', async () => {
    const paul = (await ada.get(`${home.path}/work`)).body.agents.find(
      (a: any) => a.definition.name === 'Paul',
    ).id;
    const say = async (text: string) => {
      const { body } = await ada.post(`${home.path}/talks`, {
        with: [{ kind: 'agent', id: paul }],
        text,
      });
      return until(async () => (await story(body.id)).messages[1]?.text as string);
    };
    expect(await say('USE briefing {"every":"week","days":[1],"hour":7,"about":"Money"}')).toMatch(
      /"set":true/,
    );
    const set = (await mine()).find((b) => b.agent === paul);
    expect(set.definition).toMatchObject({ about: 'Money', time: { every: 'week', hour: 7 } });
    expect(await say('USE briefing {"every":"never"}')).toBe('Stopped.');
    expect((await mine()).some((b) => b.agent === paul)).toBe(false);
    // A point that leads nowhere is refused, and said so.
    const lost = { kind: 'points', points: [{ label: 'A', about: { kind: 'case', id: paul } }] };
    expect(await say(`USE show ${JSON.stringify({ piece: lost })}`)).toMatch(/no such case/);

    await bob.put(`${home.path}/briefings/${home.nora.id}`, { time });
    expect(await mine(bob)).toHaveLength(1);
    await ada.delete(`${home.path}/members/${bob.id}`);
    const left = await later(`select person from briefings`);
    expect(left.rows).toEqual([{ person: ada.id }]);
  });
});
