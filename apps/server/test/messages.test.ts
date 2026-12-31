import { testDatabaseUrl } from '@kete/testing';
import { inSystem } from '@kete/core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('messages, through the door', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let at: string;
  let nora: string;
  let talk: string;
  const code = (r: { body: { error?: { code: string } } }) => r.body.error?.code;
  const story = async (who = ada) => (await who.get(`${at}/cases/${talk}`)).body;
  const say = async (body: object, who = ada) =>
    (await who.post(`${at}/cases/${talk}/say`, body)).body.id as string;
  const on = (message: string) => `${at}/cases/${talk}/messages/${message}`;

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
    bob = await world.person('bob');
    const home = await world.company(ada);
    at = home.path;
    nora = home.nora.id;
    await world.join(at, ada, bob, 'member');
    await world.machine(ada);
    const members = [
      { kind: 'person', id: bob.id },
      { kind: 'agent', id: nora },
    ];
    talk = (await ada.post(`${at}/talks`, { with: members, title: 'Us', group: true })).body.id;
    await ada.post(`${at}/cases/${talk}/lead`, { lead: 'none' });
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('1 and 2. a record is joined by whoever sees it, and named to nobody else', async () => {
    const model = (await ada.get(`${at}/models`)).body[0].id;
    const made = await ada.post(`${at}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title: 'Paul Aubry' } }],
    });
    expect(made.status).toBeLessThan(300);
    const [record] = (await ada.get(`${at}/search?q=aubry`)).body;
    await say({ records: [record.id] });
    expect((await story(bob)).messages.at(-1).records).toEqual([record.id]);
    const closed = await ada.put(`${at}/rights`, {
      who: { kind: 'one', id: bob.id },
      page: model,
      level: 'none',
    });
    expect(closed.status).toBeLessThan(300);
    expect((await bob.get(`${at}/records/${record.id}`)).status).toBeGreaterThan(399);
    expect(JSON.stringify(await story(bob))).not.toContain('Aubry');
    const refused = await bob.post(`${at}/cases/${talk}/say`, { records: [record.id] });
    expect(refused.status).toBeGreaterThan(399);
  });

  test('4, 6 and 7. corrected and taken back by whoever said it, its files with it', async () => {
    const file = (await ada.send(at, 'plan.txt', 'the plan')).body.id;
    const message = await say({ text: 'The plan', files: [file] });
    expect((await ada.put(`${on(message)}/text`, { text: '' })).status).toBe(204);
    expect(code(await bob.put(`${on(message)}/text`, { text: 'x' }))).toBe('not_allowed');
    expect((await bob.delete(on(message))).status).toBe(403);
    expect((await ada.delete(on(message))).status).toBe(204);
    expect((await ada.get(`${at}/files/${file}/about`)).status).toBe(404);
    const { rows } = await inSystem(world.db, (tx) =>
      tx.query('select 1 from files where id = $1', [file]),
    );
    expect(rows).toEqual([]);
  });

  test('8. stopped: its program stops, what it wrote stays, it answers again at once', async () => {
    await say({ text: `@Nora SLOW ${'one two three four '.repeat(12)}` });
    const run = await until(async () =>
      (await story()).runs.find((r: { state: string }) => r.state === 'running'),
    );
    await new Promise((ok) => setTimeout(ok, 1500));
    const from = Date.now();
    expect((await bob.post(`${at}/cases/${talk}/runs/${run.id}/stop`)).status).toBe(204);
    const cut = await until(async () =>
      (await story()).messages.find((m: { run: string }) => m.run === run.id),
    );
    expect(Date.now() - from).toBeLessThan(2000);
    expect(cut.text).toMatch(/^one two/);
    expect(cut.text.length).toBeLessThan(150);
    expect((await story()).runs.at(-1)).toMatchObject({
      state: 'dropped',
      stopped: { by: { id: bob.id } },
    });
    expect(world.journal.at(-1)).toContain('error');
    await say({ text: '@Nora and now?' });
    await until(async () =>
      (await story()).messages.find((m: { text: string }) =>
        /You said: @Nora and now/.test(m.text),
      ),
    );
  });
});
