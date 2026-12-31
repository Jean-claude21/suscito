import { createTestDevice, type TestDevice, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('on a device', () => {
  let world: World;
  let ada: Awaited<ReturnType<World['person']>>;
  let bob: typeof ada;
  let home: Awaited<ReturnType<World['company']>>;
  let phone: TestDevice;
  const got = () => phone.got.map((g) => g.notice);
  const last = (n: number) => until(async () => phone.got[n]?.notice);
  const talk = async (by: typeof ada, input: object) =>
    (await by.post(`${home.path}/talks`, input)).body;

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada', 'fr');
    bob = await world.person('bob');
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.machine(ada);
    phone = await createTestDevice();
  });
  afterAll(async () => {
    await phone?.stop();
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('it is added by its person, and told at once', async () => {
    const { status } = await ada.post('/v1/me/devices', {
      subscription: phone.subscription,
      name: 'Phone',
    });
    expect(status).toBe(201);
    expect(got()).toEqual([
      { title: 'C’est prêt', text: 'Suscito vous préviendra ici.', path: '/', subject: 'first' },
    ]);
    // Given again when the application opens: nothing is said twice.
    await ada.post('/v1/me/devices', { subscription: phone.subscription, name: 'Phone' });
    expect(got()).toHaveLength(1);
    const { body } = await ada.get('/v1/me/devices');
    expect(body.devices).toHaveLength(1);
    expect((await bob.get('/v1/me/devices')).body.devices).toEqual([]);
    expect((await bob.delete(`/v1/me/devices/${body.devices[0].id}`)).status).toBe(204);
    expect((await ada.get('/v1/me/devices')).body.devices).toHaveLength(1);
    expect((await ada.post('/v1/me/devices', { subscription: {} })).status).toBe(400);
  });

  test('an agent answers, a colleague writes: told, never by e-mail', async () => {
    const { id } = await talk(ada, { with: [{ kind: 'agent', id: home.nora.id }], text: 'Hi' });
    expect(await last(1)).toMatchObject({
      title: 'Nora',
      path: `/c/${home.id}/talks/${id}`,
      subject: `talks/${id}`,
    });
    const own = await talk(bob, { with: [{ kind: 'person', id: ada.id }], text: '**Hello** Ada' });
    expect(await last(2)).toMatchObject({ title: 'bob', text: 'Hello Ada' });
    // What one says oneself is not told to oneself; nor to someone without a device.
    await ada.post(`${home.path}/cases/${own.id}/say`, { text: 'Hello Bob' });
    await world.engine.settle();
    expect(got()).toHaveLength(3);
    expect(world.sent.filter((m) => !/invite/.test(m.subject))).toEqual([]);
  });

  test('in a group, only whoever is named', async () => {
    const eve = await world.person('eve');
    await world.join(home.path, ada, eve, 'member');
    const group = await talk(bob, {
      with: [ada, eve].map((p) => ({ kind: 'person', id: p.id })),
      title: 'Us',
      text: 'Good morning',
    });
    await world.engine.settle();
    expect(got()).toHaveLength(3);
    await bob.post(`${home.path}/cases/${group.id}/say`, { text: '@ada look' });
    expect(await last(3)).toMatchObject({ title: 'bob', text: '@ada look' });
  });

  test('a decision goes to the device, else by e-mail', async () => {
    const write = (subject: string) =>
      ada.post(`${home.path}/messages`, { from: 'zoe@example.org', subject, text: 'How much?' });
    const before = world.sent.length;
    await write('A chair');
    const told = await until(async () => got().find((n) => n.path.includes('/requests/')));
    expect(told.title).toBe('Company\u00a0: une décision vous attend');
    // In the words of the matter, never the name of an action in another language.
    expect(told.text).toBe('zoe@example.org · Re: A chair');
    expect(world.sent.length).toBe(before);
    phone.service.answers = 410;
    await write('A table');
    const mail = await until(async () => world.sent.slice(before)[0]);
    expect(mail).toMatchObject({ to: ada.email });
    expect((await ada.get('/v1/me/devices')).body.devices).toEqual([]);
  });
});
