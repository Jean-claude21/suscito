/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('an agent that no longer has to ask', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let model: string;
  let fills: string;
  let offer: any;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const change = (ops: object[]) => ada.post(`${home.path}/changes`, { ops });
  const at = () => `${home.path}/attributions/${fills}/trust`;
  const trust = async (who = ada) => (await who.get(at())).body;
  const asked = async () => (await ada.get(`${home.path}/requests`)).body as any[];
  const lines = async () => JSON.stringify((await ada.get(`${home.path}/history`)).body);
  /** One work, up to its result: what is asked of it, or nothing. */
  const done = async (title: string) => {
    const made = await change([{ kind: 'record.create', model, values: { title } }]);
    const { id } = made.body.effects[0];
    const matter = await until(async () => {
      const all = (await ada.get(`${home.path}/cases?kind=case`)).body as any[];
      const one = all.find((c) => c.title.includes(title));
      if (!one) return null;
      const { body } = await ada.get(`${home.path}/cases/${one.id}`);
      const [run] = body.runs;
      return run && ['asked', 'done'].includes(run.state) && body;
    });
    const waits = matter.requests.find((r: any) => r.kind === 'result' && r.state === 'open');
    return { id, waits };
  };

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    const fields = [
      { kind: 'text', key: 'title', label: 'Name' },
      { kind: 'number', key: 'days', label: 'Days' },
    ];
    model = (await change([{ kind: 'model.create', name: 'Order', fields }])).body.effects[0].id;
    fills = (
      await ada.post(`${home.path}/attributions`, {
        definition: {
          name: 'Fill',
          purpose: [
            'DO save_record {"record":"RECORD","values":{"days":3}}',
            'DO publish_result {"said":"done"}',
          ].join('\n'),
          holder: { kind: 'agent', id: home.nora.id },
          wake: { start: { on: 'record', model, change: 'created' } },
          result: {
            fact: 'filled',
            fields: [{ kind: 'text', key: 'said', label: 'Said' }],
            review: true,
          },
        },
      })
    ).body.id;
    await world.machine(ada);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('ten works looked at make a proposal, that nobody is disturbed for', async () => {
    expect(await trust()).toMatchObject({ trust: { state: 'asks', seen: 0 }, waits: null });
    for (let i = 0; i < 10; i++) {
      const { waits } = await done(`Chair ${i}.`);
      const yes = await ada.post(`${home.path}/requests/${waits.id}`, { do: 'accept' });
      expect(yes.status).toBe(204);
    }
    offer = (await asked()).find((r) => r.kind === 'trust');
    expect(offer.body).toMatchObject({ attribution: fills, opens: ['result'], seen: 10 });
    // A letter for a result that waits may leave a little late; none leaves for this proposal.
    const told = world.sent.filter((m) => m.subject.endsWith('a decision awaits you'));
    expect(told.length).toBeLessThanOrEqual(10);
    expect(await trust(bob)).toMatchObject({ trust: { state: 'offered' }, waits: offer.id });
  }, 60_000);

  test('only who manages lets it go alone, and may take it back', async () => {
    const answer = (who: Person) => who.post(`${home.path}/requests/${offer.id}`, { do: 'accept' });
    expect((await answer(bob)).status).toBe(403);
    expect((await answer(ada)).status).toBe(204);
    expect(await trust()).toMatchObject({ trust: { state: 'alone', by: { id: ada.id } } });
    expect(await lines()).toContain('"alone"');
    expect(code(await bob.delete(at()))).toEqual([403, 'not_allowed']);
    expect((await ada.delete(at())).status).toBe(204);
    expect(code(await ada.delete(at()))).toEqual([409, 'outdated']);
    expect(await trust()).toMatchObject({ trust: { state: 'asks', seen: 0 } });
    expect(await lines()).toContain('"asks"');
  });
});
