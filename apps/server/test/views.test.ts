import { randomUUID } from 'node:crypto';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
// The smallest picture there is.
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe.skipIf(!url)('views', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const model = randomUUID();
  const write = (who: Person, op: object) => who.post(`${home.path}/changes`, { ops: [op] });
  const post = (values: object, who = ada) => write(who, { kind: 'record.create', model, values });

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all([
      world.person('ada'),
      world.person('bob'),
      world.person('eve'),
    ]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await write(ada, {
      kind: 'model.create',
      id: model,
      name: 'Posts',
      fields: [
        { kind: 'text', key: 'title', label: 'Name' },
        { kind: 'choice', key: 'step', label: 'Step', options: ['idea', 'out'] },
        { kind: 'date', key: 'day', label: 'Day' },
        { kind: 'money', key: 'cost', label: 'Cost' },
        { kind: 'who', key: 'who', label: 'Who' },
        { kind: 'file', key: 'photo', label: 'Photo', pictures: true },
      ],
    });
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('how one reads a list is theirs alone, in this company alone, and one gesture undoes it', async () => {
    const place = `model:${model}`;
    const look = { order: { by: 'day', down: true }, fields: ['step', 'day'] };
    const set = (what: object | null, who = ada, path = home.path, at = place) =>
      who.put(`${path}/looks`, { place: at, look: what });
    const of = async (who: Person, path = home.path) => (await who.get(`${path}/looks`)).body;
    expect((await set(look)).status).toBe(204);
    expect(await of(ada)).toEqual({ [place]: look });
    expect(await of(bob)).toEqual({});
    expect((await eve.get(`${home.path}/looks`)).status).toBe(404);
    const elsewhere = `/v1/c/${(await ada.post('/v1/companies', { name: 'Else' })).body.id}`;
    expect(await of(ada, elsewhere)).toEqual({});
    // One replaces the other; what says nothing is not kept.
    await set({ fields: ['cost'] });
    expect(await of(ada)).toEqual({ [place]: { fields: ['cost'] } });
    for (const nothing of [null, {}]) {
      await set(look);
      expect((await set(nothing)).status).toBe(204);
      expect(await of(ada)).toEqual({});
    }
    expect((await set({ fields: [] })).status).toBe(400);
    expect((await set(look, ada, home.path, 'model:x')).status).toBe(400);
  });

  test('a person or an agent of the company is named, nobody else; « me » is who asks', async () => {
    expect((await post({ title: 'By Bob', who: bob.id })).status).toBe(200);
    expect((await post({ title: 'By Nora', who: home.nora.id })).status).toBe(200);
    const stranger = await post({ title: 'By Eve', who: eve.id });
    expect([stranger.status, stranger.body.error.code]).toEqual([422, 'who_unknown']);
    const mine = async (who: Person) =>
      (
        await who.post(`${home.path}/records/list`, {
          model,
          where: [{ field: 'who', is: 'equal', value: 'me' }],
          // Nobody asks in the name of another.
          asker: { me: bob.id },
        })
      ).body.records.map((r: { title: string }) => r.title);
    expect(await mine(bob)).toEqual(['By Bob']);
    expect(await mine(ada)).toEqual([]);
  });

  test('a picture given to a record is kept with it; a text is not a picture', async () => {
    const photo = (await ada.send(home.path, 'dot.png', DOT)).body;
    const words = (await ada.send(home.path, 'note.txt', 'words')).body;
    expect((await post({ title: 'Seen', photo: photo.id })).status).toBe(200);
    expect((await post({ title: 'Read', photo: words.id })).body.error.code).toBe('file_unknown');
    const kept = (await ada.get(`${home.path}/files`)).body;
    expect(kept.map((f: { name: string }) => f.name)).toEqual(['dot.png']);
    expect(kept[0].on[0].kind).toBe('record');
  });

  test('a view is saved and everyone hears of it; a private one stays with its author', async () => {
    const saved = await bob.post(`${home.path}/views`, {
      view: { name: 'By step', model, shape: 'columns', by: 'step' },
    });
    expect(saved.status).toBe(200);
    await bob.post(`${home.path}/views`, { private: true, view: { name: 'Mine', model } });
    const names = async (who: Person) =>
      (await who.get(`${home.path}/views`)).body.map(
        (v: { view: { name: string } }) => v.view.name,
      );
    expect(await names(bob)).toEqual(['By step', 'Mine']);
    expect(await names(ada)).toEqual(['By step']);
    expect((await eve.get(`${home.path}/views`)).status).toBe(404);
    const board = await ada.post(`${home.path}/boards`, {
      board: { name: 'Week', tiles: [{ view: saved.body.id }] },
    });
    expect(
      (await bob.post(`${home.path}/boards`, { id: board.body.id, board: { name: 'No' } })).status,
    ).toBe(403);
    expect(
      (await ada.post(`${home.path}/boards`, { about: 'anything', board: { name: 'No' } })).status,
    ).toBe(400);
  });

  test('a count is asked to the base, at the door too: an agent adds up without reading all', async () => {
    await post({ title: 'One', step: 'out', cost: '0.10', day: '2026-12-01' });
    await post({ title: 'Two', step: 'out', cost: '0.20', day: '2026-12-02' });
    const sum = await ada.post(`${home.path}/records/summary`, {
      model,
      where: [{ field: 'day', is: 'equal', value: 'month' }],
      asker: { day: '2026-12-26' },
      measure: { of: 'sum', field: 'cost' },
      parts: [{ by: 'step' }],
    });
    expect(sum.body.groups).toEqual([{ keys: ['out'], count: 2, value: '0.30' }]);
    await world.machine(ada);
    const talk = (
      await ada.post(`${home.path}/talks`, {
        with: [{ kind: 'agent', id: home.nora.id }],
        text: `USE summarize_records ${JSON.stringify({ model, measure: { of: 'sum', field: 'cost' } })}`,
      })
    ).body;
    const said = await until(async () =>
      (await ada.get(`${home.path}/cases/${talk.id}`)).body.messages.find(
        (m: { actor: { kind: string } }) => m.actor.kind === 'agent',
      ),
    );
    expect(said.text).toContain('"value":"0.30"');
    await ada.post(`${home.path}/cases/${talk.id}/say`, { text: 'USE list_people {}' });
    await until(async () =>
      (await ada.get(`${home.path}/cases/${talk.id}`)).body.messages.some((m: { text: string }) =>
        m.text.includes(bob.id),
      ),
    );
  });
});
