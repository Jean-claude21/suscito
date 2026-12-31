/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('wakes', () => {
  let world: World;
  let ada: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let model: string;
  const cases = async () => (await ada.get(`${home.path}/cases?kind=case`)).body as any[];
  const story = async (id: string) => (await ada.get(`${home.path}/cases/${id}`)).body;
  const attribution = (name: string, wake: object, todo: string) =>
    ada.post(`${home.path}/attributions`, {
      definition: {
        name,
        purpose: `Do it.\n${todo}`,
        holder: { kind: 'agent', id: home.nora.id },
        wake,
        result: {
          fact: name.toLowerCase(),
          fields: [{ kind: 'text', key: 'said', label: 'Said' }],
        },
      },
    });
  const gives = 'DO publish_result {"said":"done"}';
  const given = (name: string) =>
    until(async () => {
      for (const c of await cases()) {
        const told = await story(c.id);
        if (told.facts.some((f: any) => f.name === name)) return told;
      }
      return undefined;
    });
  /** What time does by itself. */
  const later = (sql: string) => inSystem(world.db, (tx) => tx.query(sql));

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    home = await world.company(ada);
    model = (await ada.get(`${home.path}/models`)).body[0].id;
    await world.machine(ada);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('a record that is made starts the work, that ends by itself', async () => {
    await attribution('Welcomed', { start: { on: 'record', model, change: 'created' } }, gives);
    await ada.post(`${home.path}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title: 'Zoe' } }],
    });
    const told = await given('welcomed');
    expect(told.case.title).toBe('Zoe');
    expect(told.facts[0]).toMatchObject({ name: 'record_moved', actor: { id: ada.id } });
  });

  test('what moved is told, but not which record to someone it is closed to', async () => {
    const bea = await world.person('bea');
    await world.join(home.path, ada, bea, 'member');
    const told = await given('welcomed');
    const close = (level: string | null) =>
      ada.put(`${home.path}/rights`, { who: { kind: 'one', id: bea.id }, page: model, level });
    const seen = async () => {
      const facts = [
        ...(await bea.get(`${home.path}/cases/${told.case.id}`)).body.facts,
        ...(await bea.get(`${home.path}/recent`)).body,
      ].filter((f: any) => f.name === 'record_moved');
      expect(facts).toHaveLength(2);
      return facts.map((f: any) => f.values);
    };
    for (const values of await seen()) expect(values.title).toBe('Zoe');
    // Neither at all, nor when only their own are open to them.
    for (const level of ['none', 'mine']) {
      expect((await close(level)).status).toBeLessThan(300);
      for (const values of await seen())
        expect(values).toEqual({ closed: true, change: 'created' });
    }
    await close(null);
    for (const values of await seen()) expect(values.title).toBe('Zoe');
  });

  test('an hour set starts the work when it comes, with nobody asking', async () => {
    const wake = { start: { on: 'time', every: 'day', hour: 9, zone: 'Europe/Paris' } };
    const { body } = await attribution('Morning', wake, gives);
    await later(`update alarms set at = now() + interval '1 second'`);
    // As a server that starts does: it sets its clock on what comes next.
    await world.engine.start();
    const told = await given('morning');
    expect(told.facts[0].name).toBe('hour_came');
    const now = await ada.post(`${home.path}/attributions/${body.id}/start`);
    expect(now.status).toBe(201);
    expect(now.body.case).not.toBe(told.case.id);
  });

  test('a reminder comes in the talk, and by e-mail to whoever is away', async () => {
    const at = { with: [{ kind: 'agent', id: home.nora.id }] };
    const { body } = await ada.post(`${home.path}/talks`, {
      ...at,
      text: 'USE come_back {"in_minutes":60,"why":"call Paul"}',
    });
    const waits = await until(async () => {
      const told = await story(body.id);
      return told.messages.length > 1 && told.runs.find((r: any) => r.back && r.state === 'ready');
    });
    expect(waits.back).toBe('call Paul');
    const before = world.sent.length;
    expect(
      (await ada.post(`${home.path}/cases/${body.id}/returns/${waits.id}`, { when: 'now' })).status,
    ).toBe(204);
    await until(async () =>
      (await story(body.id)).messages.find((m: any) => m.text === 'Here I am: call Paul'),
    );
    const mail = await until(async () => world.sent.slice(before)[0]);
    expect(mail).toMatchObject({ to: ada.email, subject: expect.stringContaining('a reminder') });
    expect(mail.text).toContain(`/talks/${body.id}`);
  });

  test('the clock of a person is told by their browser', async () => {
    expect((await ada.post('/v1/me/zone', { zone: 'Mars/Base' })).status).toBe(400);
    await ada.post('/v1/me/zone', { zone: 'America/Montreal' });
    expect((await ada.get('/v1/me')).body.zone).toBe('America/Montreal');
  });
});
