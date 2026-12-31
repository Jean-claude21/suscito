import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('steps nobody holds, from one company to another', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let at: string;
  let models: string[];
  const company = async (who: Person, name: string) =>
    `/v1/c/${(await who.post('/v1/companies', { name })).body.id}`;
  const write = async (who: Person, on: string, ops: object[]) => {
    const { status, body } = await who.post(`${on}/changes`, { ops });
    expect(status, JSON.stringify(body)).toBe(200);
    return body.effects as any[];
  };
  const modelOf = async (who: Person, on: string, name: string) =>
    (await who.get(`${on}/models`)).body.find((m: any) => m.name === name);
  const listOf = async (who: Person, on: string, model: string) =>
    (await who.post(`${on}/records/list`, { model })).body.records as any[];
  const save = async (definition: object) => {
    const { status, body } = await ada.post(`${at}/attributions`, { enabled: true, definition });
    expect(status, JSON.stringify(body)).toBe(200);
    return body;
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    at = await company(ada, 'Source');
    await write(ada, at, [
      {
        kind: 'model.create',
        name: 'Orders',
        fields: [
          { kind: 'text', key: 'title', label: 'Title' },
          { kind: 'choice', key: 'state', label: 'State', options: ['Open', 'Agreed'] },
          { kind: 'date', key: 'due', label: 'Due' },
        ],
      },
    ]);
    const orders = (await modelOf(ada, at, 'Orders')).id;
    await write(ada, at, [
      {
        kind: 'model.create',
        name: 'Visits',
        fields: [
          { kind: 'text', key: 'title', label: 'Title', required: true },
          { kind: 'link', key: 'for', label: 'For', model: orders },
          { kind: 'who', key: 'who', label: 'Who' },
        ],
      },
    ]);
    const visits = (await modelOf(ada, at, 'Visits')).id;
    const agreed = {
      facts: [],
      start: {
        on: 'record',
        model: orders,
        field: 'state',
        where: [{ field: 'state', is: 'equal', value: 'Agreed' }],
      },
    };
    await save({
      name: 'Plan the visit',
      holder: { kind: 'auto', id: 'auto' },
      wake: agreed,
      does: {
        kind: 'make',
        model: visits,
        who: ada.id,
        values: { title: { read: 'title' }, for: { self: true } },
      },
      result: { fact: 'visit', title: 'Visit planned' },
    });
    await save({
      name: 'Give it to someone',
      holder: { kind: 'auto', id: 'auto' },
      wake: { facts: ['visit'] },
      does: { kind: 'change', who: ada.id, values: { who: { value: ada.id } } },
      result: { fact: 'given', title: 'Visit given' },
    });
    await save({
      name: 'Call before',
      purpose: 'Call them before the day.',
      holder: { kind: 'person', id: ada.id },
      wake: { ...agreed, after: { n: -2, unit: 'day', from: 'due' } },
      result: {
        fact: 'called',
        title: 'They were called',
        fields: [{ kind: 'text', key: 'said', label: 'What they said' }],
      },
    });
    models = [orders, visits];
  }, 60_000);
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  const day = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

  test('11 and 13. they work where they are installed, and a record says what comes next', async () => {
    const { status, body } = await ada.post(`${at}/apps/pack`, { name: 'Visits', models });
    expect(status, JSON.stringify(body)).toBe(200);
    const { file, look } = body;
    expect(look.attributions.map((a: any) => a.auto).sort()).toEqual([false, true, true]);
    expect(file.attributions).toHaveLength(3);
    expect(JSON.stringify(file)).not.toContain(ada.id);
    // Who it was given to is of the first company: there, it is asked.
    const giving = file.attributions.find((a: any) => a.definition.name === 'Give it to someone');
    expect(giving.definition.does).toMatchObject({ who: 'installer', values: {}, agree: true });

    const there = await company(bob, 'Other');
    const installed = await bob.post(`${there}/apps`, { file });
    expect(installed.status, JSON.stringify(installed.body)).toBe(201);
    const [orders, visits] = await Promise.all(
      ['Orders', 'Visits'].map(async (n) => (await modelOf(bob, there, n)).id),
    );
    const [{ id }] = await write(bob, there, [
      {
        kind: 'record.create',
        model: orders,
        values: { title: 'Ten chairs', state: 'Agreed', due: day(10) },
      },
    ]);
    const [visit] = await listOf(bob, there, visits);
    expect(visit).toMatchObject({ title: 'Ten chairs' });
    const { body: next } = await bob.get(`${there}/records/${id}/next`);
    const call = next.find((n: any) => n.name === 'Call before');
    expect(call).toMatchObject({ state: 'waiting' });
    expect(new Date(call.at).toISOString().slice(0, 10)).toBe(day(8));
    expect(next.find((n: any) => n.name === 'Give it to someone')).toMatchObject({
      person: bob.id,
      request: expect.any(String),
    });
    // Planned: it can be had at once.
    const now = await bob.post(`${there}/cases/${call.case}/returns/${call.run}`, { when: 'now' });
    expect(now.status, JSON.stringify(now.body)).toBeLessThan(300);
    const after = (await bob.get(`${there}/records/${id}/next`)).body;
    expect(after.find((n: any) => n.name === 'Call before')).toMatchObject({ person: bob.id });
    // Nobody else reads what goes on about a record they cannot see.
    expect((await ada.get(`${there}/records/${id}/next`)).status).toBe(404);
  });
});
