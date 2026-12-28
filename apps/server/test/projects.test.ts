/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { randomUUID } from 'node:crypto';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();

/** Ada manages, Bea leads the project, Cyd has a step in it, Dan only reads. */
describe.skipIf(!url)('projects', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let cyd: Person;
  let dan: Person;
  let c: string;
  let made: any;
  const steps = ['Book', 'Print', 'Go'].map((name) => ({ id: randomUUID(), name }));
  const all = async (who: Person) => (await who.get(`${c}/work`)).body.projects;
  const save = (who: Person, next: object, id: string | undefined = made?.id) =>
    who.post(`${c}/projects`, { id, definition: { ...made?.definition, ...next } });
  const tick = (who: Person, i: number, done = true) =>
    who.put(`${c}/projects/${made.id}/steps/${steps[i]!.id}`, { done });

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bea, cyd, dan] = (await Promise.all(
      ['ada', 'bea', 'cyd', 'dan'].map((name) => world.person(name)),
    )) as [Person, Person, Person, Person];
    c = `/v1/c/${(await ada.post('/v1/companies', { name: 'Works' })).body.id}`;
    await world.join(c, ada, bea, 'member');
    await world.join(c, ada, cyd, 'member');
    await world.join(c, ada, dan, 'reader');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('who manages begins it, everyone sees it', async () => {
    const definition = {
      name: 'The fair',
      objective: { text: 'Twenty contacts', now: 0, target: 20 },
      members: [bea, cyd].map(({ id }) => ({ kind: 'person', id, part: 'Helps' })),
      lead: bea.id,
      steps: [
        { ...steps[0], who: cyd.id },
        { ...steps[1], who: bea.id },
        { ...steps[2], who: null },
      ],
    };
    expect((await bea.post(`${c}/projects`, { definition })).status).toBe(403);
    expect((await ada.post(`${c}/projects`, { definition: { name: 'No aim' } })).status).toBe(400);
    const strange = [{ kind: 'person', id: randomUUID(), part: '' }];
    expect(
      (await ada.post(`${c}/projects`, { definition: { ...definition, members: strange } })).status,
    ).toBe(400);
    made = (await ada.post(`${c}/projects`, { definition })).body;
    expect(await all(dan)).toEqual([made]);
  });

  test('who leads it changes it, others do not, and nobody else removes it', async () => {
    expect((await save(bea, { why: 'To meet people' })).status).toBe(200);
    expect((await save(cyd, { lead: cyd.id })).status).toBe(403);
    expect((await save(dan, { why: 'x' })).status).toBe(403);
    // Leading one gives nothing over another.
    expect((await save(bea, { name: 'Mine' }, randomUUID())).status).toBe(403);
    expect((await bea.delete(`${c}/projects/${made.id}`)).status).toBe(403);
    [made] = await all(ada);
    expect(made.definition).toMatchObject({ why: 'To meet people', lead: bea.id });
  });

  test('each ticks their own step, at the same moment too', async () => {
    expect((await tick(cyd, 1)).status).toBe(403);
    expect((await tick(dan, 0)).status).toBe(403);
    expect(
      (await Promise.all([tick(cyd, 0), tick(bea, 1), tick(ada, 2)])).map((a) => a.status),
    ).toEqual([200, 200, 200]);
    const [now] = await all(ada);
    expect(now.definition.steps.map((s: any) => s.done)).toEqual([true, true, true]);
    expect((await tick(cyd, 0, false)).status).toBe(200);
  });

  test('it is pinned, and goes from the menu once removed; who leaves the company leaves it', async () => {
    expect((await cyd.put(`${c}/menu/pins/project/${made.id}`)).status).toBe(204);
    expect((await cyd.get(`${c}/menu`)).body.pins).toEqual([{ kind: 'project', id: made.id }]);
    expect((await ada.delete(`${c}/members/${bea.id}`)).status).toBe(204);
    const [now] = await all(ada);
    expect(now.definition).toMatchObject({ lead: null, members: [{ id: cyd.id }] });
    expect(now.definition.steps[1].who).toBe(null);
    expect((await ada.delete(`${c}/projects/${made.id}`)).status).toBe(204);
    expect((await cyd.get(`${c}/menu`)).body.pins).toEqual([]);
    expect((await ada.delete(`${c}/projects/${made.id}`)).status).toBe(404);
  });
});
