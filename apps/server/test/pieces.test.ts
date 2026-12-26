/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('pieces', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const story = async (id: string) => (await ada.get(`${home.path}/cases/${id}`)).body;
  /** Says it to Nora, who does as she is told. */
  const talk = async (text: string) =>
    (await ada.post(`${home.path}/talks`, { with: [{ kind: 'agent', id: home.nora.id }], text }))
      .body.id as string;
  const asked = (id: string) =>
    until(async () => (await story(id)).requests.find((r: any) => r.state === 'open'));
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

  test('a form is answered with a file, that the agent may then read', async () => {
    const piece = {
      kind: 'form',
      fields: [
        { kind: 'text', key: 'who', label: 'Who', required: true },
        { kind: 'file', key: 'plan', label: 'Plan' },
      ],
      values: { who: 'Ada' },
    };
    const id = await talk(`USE ask_person ${JSON.stringify({ question: 'Who?', piece })}`);
    const ask = await asked(id);
    expect(ask.body.piece.values).toEqual({ who: 'Ada' });
    const at = `${home.path}/requests/${ask.id}`;
    expect((await ada.post(at, { do: 'reply', piece: {} })).body.error.code).toBe('bad_values');

    const plan = (await ada.send(home.path, 'plan.txt', new TextEncoder().encode('North'))).body;
    // One she does not see cannot be brought in by its id.
    const his = (await bob.send(home.path, 'his.txt', new TextEncoder().encode('Secret'))).body;
    await bob.post(`${home.path}/talks`, {
      with: [{ kind: 'agent', id: home.nora.id }],
      text: 'For us',
      files: [his.id],
    });
    const wrong = await ada.post(at, { do: 'reply', piece: { who: 'Ada', plan: his.id } });
    expect(wrong.status).toBe(404);
    expect((await ada.post(at, { do: 'reply', piece: { who: 'Eve', plan: plan.id } })).status).toBe(
      204,
    );
    const said = await until(async () =>
      (await story(id)).messages.find((m: any) => m.text.startsWith('I received')),
    );
    expect(said.text).toContain('"who":"Eve"');
    expect(said.text).toContain('"what_they_changed":["Who"]');
    expect((await story(id)).files.map((f: any) => f.id)).toContain(plan.id);
    // The answer stays readable afterwards.
    const { answer } = (await story(id)).requests[0];
    expect(answer.piece).toEqual({ who: 'Eve', plan: plan.id });
  });

  test('something is shown in the talk; what is badly described is not', async () => {
    const chart = { kind: 'chart', title: 'By month', labels: ['a', 'b'] };
    const good = { ...chart, series: [{ name: 'n', values: [1, 2] }] };
    const id = await talk(`USE show ${JSON.stringify({ piece: good })}`);
    await until(async () => (await story(id)).messages.length === 3);
    expect((await story(id)).messages[1]).toMatchObject({ text: '', piece: good });
    const bad = await talk(
      `USE show ${JSON.stringify({ piece: { ...chart, series: [{ name: 'n', values: [1] }] } })}`,
    );
    const { messages } = await until(async () => {
      const s = await story(bad);
      return s.messages.length === 2 && s;
    });
    expect(messages[1].piece).toBeNull();
    expect(messages[1].text).toContain('one value for each label');
  });

  test('an e-mail kept as a draft does not leave, and becomes a document', async () => {
    const before = world.sent.length;
    const mail = { to: 'lea@example.com', subject: 'Re: 1/2', text: 'Hello' };
    const id = await talk(`USE act_send_message ${JSON.stringify(mail)}`);
    const ask = await asked(id);
    expect(ask.body.others).toEqual(['draft']);
    const kept = { do: 'other', other: 'draft', values: { text: 'Dear Lea' } };
    expect((await ada.post(`${home.path}/requests/${ask.id}`, kept)).status).toBe(204);
    const { files, actions } = await until(async () => {
      const s = await story(id);
      return s.actions[0]?.state === 'done' && s;
    });
    expect(files[0]).toMatchObject({ name: 'Re 1 2.md' });
    expect(actions[0]).toMatchObject({ state: 'done', way: 'draft' });
    expect((await ada.get(`${home.path}/files/${files[0].id}`)).body).toContain('Dear Lea');
    expect(world.sent.slice(before).filter((m) => m.to === mail.to)).toEqual([]);
  });
});
