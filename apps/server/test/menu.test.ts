/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();

/** Ada manages, Bea works. What each keeps at hand, and the applications by what they hold. */
describe.skipIf(!url)('menu', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let c: string;
  let work: any;
  let models: any[];
  let boards: any[];
  const menu = async (who: Person) => (await who.get(`${c}/menu`)).body;
  const pin = (who: Person, kind: string, id: string) => who.put(`${c}/menu/pins/${kind}/${id}`);
  const right = (page: string, level: string | null) =>
    ada.put(`${c}/rights`, { who: { kind: 'everyone', id: '' }, page, level });

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea] = await Promise.all([world.person('ada'), world.person('bea')]);
    const { body } = await ada.post('/v1/companies', { name: 'Works' });
    c = `/v1/c/${body.id}`;
    const { body: file } = await ada.get(`${c}/apps/ready/content-team`);
    await ada.post(`${c}/apps`, { file });
    await world.join(c, ada, bea, 'member');
    [work, models, boards] = (
      await Promise.all(['work', 'models', 'boards'].map((what) => ada.get(`${c}/${what}`)))
    ).map((a) => a.body);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('an application shows what is open of it, and is not named when nothing is', async () => {
    const [app] = (await menu(bea)).apps;
    expect(app.models.sort()).toEqual(models.map((m) => m.id).sort());
    const shown = app.pages.flatMap((p: any) => p.board ?? []);
    expect(shown).toEqual(boards.map((b) => b.id));
    for (const m of models) await right(m.id, 'none');
    expect((await menu(bea)).apps).toEqual([]);
    expect((await bea.get(`${c}/boards`)).body).toEqual([]);
    expect((await menu(ada)).apps).toHaveLength(1);
    await right(models[0].id, null);
    expect((await menu(bea)).apps[0].models).toEqual([models[0].id]);
    for (const m of models) await right(m.id, null);
  });

  test('what is pinned is theirs, in their order, and comes back after being closed', async () => {
    const talk = await bea.post(`${c}/talks`, {
      with: [{ kind: 'person', id: ada.id }],
      text: 'hello',
    });
    expect((await pin(bea, 'model', models[0].id)).status).toBe(204);
    expect((await pin(bea, 'talk', talk.body.id)).status).toBe(204);
    expect((await pin(bea, 'team', work.teams[0].id)).status).toBe(204);
    await pin(bea, 'model', models[0].id);
    const kinds = async () => (await menu(bea)).pins.map((p: any) => p.kind);
    expect(await kinds()).toEqual(['model', 'talk', 'team']);
    expect((await menu(bea)).talks).toMatchObject([{ id: talk.body.id }]);
    expect((await menu(ada)).pins).toEqual([]);
    await right(models[0].id, 'none');
    expect(await kinds()).toEqual(['talk', 'team']);
    await right(models[0].id, null);
    expect(await kinds()).toEqual(['model', 'talk', 'team']);
    await bea.delete(`${c}/menu/pins/talk/${talk.body.id}`);
    expect(await kinds()).toEqual(['model', 'team']);
    await bea.delete(`${c}/menu/pins/model/${models[0].id}`);
    await bea.delete(`${c}/menu/pins/team/${work.teams[0].id}`);
  });

  test('neither what is not there, nor what is closed, nor what others say', async () => {
    const own = await ada.post(`${c}/talks`, {
      with: [{ kind: 'agent', id: work.agents[0].id }],
      text: 'between us',
    });
    expect((await pin(bea, 'talk', own.body.id)).status).toBe(404);
    expect((await pin(bea, 'agent', crypto.randomUUID())).status).toBe(404);
    // Its identifier is right, not what it is said to be.
    expect((await pin(bea, 'board', models[0].id)).status).toBe(404);
    expect((await pin(bea, 'nothing', models[0].id)).status).toBe(400);
    await right(models[0].id, 'none');
    expect((await pin(bea, 'model', models[0].id)).status).toBe(404);
    await right(models[0].id, null);
    expect((await menu(bea)).pins).toEqual([]);
  });

  test('ten at most, even asked for at the same moment', async () => {
    const ops = Array.from({ length: 12 }, (_, i) => ({
      kind: 'model.create',
      name: `Kept ${i}`,
      fields: [{ kind: 'text', key: 'title', label: 'Name' }],
    }));
    await ada.post(`${c}/changes`, { ops });
    const kept = (await ada.get(`${c}/models`)).body.filter((m: any) => m.name.startsWith('Kept'));
    const all = await Promise.all(kept.map((m: any) => pin(bea, 'model', m.id)));
    expect(all.filter((a) => a.status === 204)).toHaveLength(10);
    expect(all.find((a) => a.status !== 204)!.body.error).toMatchObject({
      code: 'too_many_pins',
      details: { most: 10 },
    });
    expect((await menu(bea)).pins).toHaveLength(10);
  });

  test('seen as someone: their menu, that one cannot change', async () => {
    const as = async (method: string, path: string) =>
      fetch(`${world.url}${c}${path}`, {
        method,
        headers: { cookie: ada.jar, 'x-see-as': bea.id, 'content-type': 'application/json' },
        ...(method === 'GET' ? {} : { body: '{}' }),
      });
    expect(((await (await as('GET', '/menu')).json()) as any).pins).toHaveLength(10);
    expect((await as('PUT', `/menu/pins/model/${models[0].id}`)).status).toBe(403);
  });
});
