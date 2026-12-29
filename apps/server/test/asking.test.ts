/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { testDatabaseUrl } from '@kete/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('the agent where one works', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let c: string;
  let app: string;
  let zoe: string;
  let dates: string;
  let todo: string;
  let fair: string;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const change = (what: object, who = ada) => who.post(`${c}/apps/${app}/change`, what);
  const ask = (pointed: object, text = 'What of this?', who = ada) =>
    who.post(`${c}/talks`, { with: [{ kind: 'agent', id: zoe }], text, pointed });
  const story = async (id: string, who = ada) => (await who.get(`${c}/cases/${id}`)).body;
  const tasks = async (who = ada) => (await who.get(`${c}/menu`)).body.apps[0]?.tasks;

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea] = await Promise.all([world.person('ada'), world.person('bea')]);
    c = `/v1/c/${(await ada.post('/v1/companies', { name: 'Works' })).body.id}`;
    await world.join(c, ada, bea, 'member');
    await world.machine(ada);
    const file = (await ada.get(`${c}/apps/ready/events`)).body;
    app = (await ada.post(`${c}/apps`, { file, open: true })).body.id;
    zoe = (await ada.get(`${c}/work`)).body.agents[0].id;
    const models = (await ada.get(`${c}/models`)).body;
    dates = models.find((m: any) => m.name === 'Coming dates').id;
    todo = models.find((m: any) => m.name === 'Preparations').id;
    const made = await ada.post(`${c}/changes`, {
      ops: [{ kind: 'record.create', model: dates, values: { title: 'Fair', who: ada.id } }],
    });
    fair = made.body.effects[0].id;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('2, 7. the agent is told what to read, and « me » stays the person', async () => {
    const where = [{ field: 'who', is: 'equal', value: 'me' }];
    const said = await ask(
      { label: 'Events, mine', holds: [{ model: dates, where }] },
      'USE read_case {}',
    );
    expect(said.status, JSON.stringify(said.body)).toBe(201);
    const read = await until(async () => {
      const { messages } = await story(said.body.id);
      return messages?.length === 2 && messages[1].text;
    });
    expect(read).toContain('looking_at');
    expect(read).toContain('list_records');
    const { messages } = await story(said.body.id);
    expect(messages[0].pointed).toMatchObject({
      label: 'Events, mine',
      holds: [{ model: dates, where: [{ ...where[0], value: ada.id }] }],
    });
    // The same question, asked by the agent, gives the same records.
    const { holds } = messages[0].pointed;
    const list = await ada.post(`${c}/talks`, {
      with: [{ kind: 'agent', id: zoe }],
      text: `USE list_records ${JSON.stringify({ model: dates, where: holds[0].where })}`,
    });
    const found = await until(async () => {
      const { messages } = await story(list.body.id);
      return messages?.length === 2 && messages[1].text;
    });
    expect(found).toContain('Fair');
  });

  test('a record, a field, a sum; alone it names the talk; taken back, nothing is left of it', async () => {
    const field = { label: 'Who, Fair', holds: [{ model: dates, record: fair, field: 'who' }] };
    const alone = await ask(field, '');
    expect(alone.status).toBe(201);
    const { case: talk, messages } = await story(alone.body.id);
    expect(talk.title).toBe('Who, Fair');
    const sum = { model: dates, measure: { of: 'count' }, parts: [{ by: 'step' }] };
    expect((await ask({ label: 'By step', holds: [sum, { model: todo }] })).status).toBe(201);
    const at = `${c}/cases/${alone.body.id}/messages/${messages[0].id}`;
    expect((await ada.delete(at)).status).toBe(204);
    const after = (await story(alone.body.id)).messages.find((m: any) => m.id === messages[0].id);
    expect(after?.pointed ?? null).toBe(null);
  });

  test('6. one shows only what one sees', async () => {
    const show = (hold: object, who = ada) => ask({ label: 'x', holds: [hold] }, 'x', who);
    expect((await show({ model: dates, record: fair, field: 'gone' })).status).toBe(400);
    expect((await show({ model: todo, record: fair })).status).toBe(404);
    expect((await show({ model: dates, where: [{ field: 'gone', is: 'filled' }] })).status).toBe(
      400,
    );
    expect((await show({ model: randomUUID() })).status).toBe(404);
    const right = (page: string, level: string | null) =>
      ada.put(`${c}/rights`, { who: { kind: 'one', id: bea.id }, page, level });
    await right(dates, 'none');
    expect((await show({ model: dates, record: fair }, bea)).status).toBeGreaterThanOrEqual(403);
    expect((await show({ model: dates }, bea)).status).toBe(404);
    expect((await tasks(bea)).every((x: any) => x.model === todo)).toBe(true);
    expect((await tasks()).some((x: any) => x.model === dates)).toBe(true);
    await right(dates, null);
  });

  test('8, 9. who manages changes them; they go with the application', async () => {
    const one = { id: randomUUID(), name: 'Count', say: 'How many?', agent: null, wait: false };
    const set = (tasks: object[], who = ada, model = dates) =>
      change({ do: 'tasks.set', model, tasks }, who);
    expect((await set([one], bea)).status).toBe(403);
    expect((await set([{ ...one, name: ' ' }])).status).toBe(400);
    expect(
      (await set(Array.from({ length: 9 }, () => ({ ...one, id: randomUUID() })))).status,
    ).toBe(400);
    expect(code(await set([one], ada, randomUUID()))).toEqual([404, 'model_unknown']);
    const blind = (
      await ada.post(`${c}/agents`, {
        definition: {
          name: 'Max',
          access: { level: 'write', models: { [dates]: { level: 'none' } } },
        },
      })
    ).body.id;
    const no = await set([{ ...one, agent: blind }]);
    if (no.status === 200) {
      await ada.put(`${c}/rights`, { who: { kind: 'one', id: blind }, page: dates, level: 'none' });
      expect(code(await set([{ ...one, agent: blind }]))).toEqual([409, 'agent_blind']);
    } else expect(code(no)).toEqual([409, 'agent_blind']);
    expect((await set([{ ...one, agent: zoe, wait: true }])).status).toBe(200);
    const now = await tasks(bea);
    expect(now.filter((x: any) => x.model === dates)).toEqual([
      { ...one, model: dates, agent: zoe, wait: true },
    ]);
    expect(now.filter((x: any) => x.model === todo).length).toBeGreaterThan(0);
    const { file } = (await ada.post(`${c}/apps/pack`, { name: 'G', app })).body;
    expect(file.tasks).toHaveLength(now.length);
    const there = `/v1/c/${(await bea.post('/v1/companies', { name: 'Else' })).body.id}`;
    expect((await bea.post(`${there}/apps`, { file })).status).toBe(201);
    const [ours] = (await bea.get(`${there}/menu`)).body.apps;
    const count = ours.tasks.find((x: any) => x.name === 'Count');
    expect(ours.models).toContain(count.model);
    expect(count).toMatchObject({ say: 'How many?', agent: ours.holder, wait: true });
    expect([count.id, count.model, count.agent]).not.toContain(one.id);
    // Files made before say nothing of them.
    delete file.tasks;
    expect((await bea.post(`${there}/apps`, { file })).status).toBe(201);
  });

  test('9. every ready application brings some, in both languages', async () => {
    const { ready } = (await ada.get(`${c}/apps`)).body;
    for (const { key } of ready) {
      const file = (await ada.get(`${c}/apps/ready/${key}`)).body;
      expect(file.tasks.length, key).toBeGreaterThan(1);
    }
  });
});
