/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('a skill that learns', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let model: string;
  let skill: string;
  let asked: any;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const change = (ops: object[]) => ada.post(`${home.path}/changes`, { ops });
  const record = async (id: string) => (await ada.get(`${home.path}/records/${id}`)).body;
  const one = async (who = ada) => (await who.get(`${home.path}/skills/${skill}`)).body;
  const changed = async (who = ada) =>
    (await who.get(`${home.path}/skill-changes/${asked.body.change}`)).body;
  const waiting = async () =>
    ((await ada.get(`${home.path}/requests`)).body as any[]).find((r) => r.kind === 'skill');
  /** What time does by itself. */
  const later = async () => {
    await inSystem(world.db, (tx) =>
      tx.query(`update runs set not_before = now() where learns is not null and state = 'ready'`),
    );
    await world.engine.start();
  };
  /** A record that the agent fills by following its skill. */
  const filled = async (title: string) => {
    const made = await change([{ kind: 'record.create', model, values: { title } }]);
    const { id } = made.body.effects[0];
    await until(async () => (await record(id)).values.days !== undefined);
    return id as string;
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
    skill = (
      await ada.post(`${home.path}/skills`, {
        name: 'Plan',
        text: 'Count 3 days.',
        to: `agent:${home.nora.id}`,
      })
    ).body.id;
    await ada.post(`${home.path}/attributions`, {
      definition: {
        name: 'Fill',
        purpose: [
          'DO open_skill {"skill":"Plan"}',
          'DO save_record {"record":"RECORD","values":{"days":"KNOWN"}}',
          'DO publish_result {"said":"done"}',
        ].join('\n'),
        holder: { kind: 'agent', id: home.nora.id },
        wake: { start: { on: 'record', model, change: 'created' } },
        result: { fact: 'filled', fields: [{ kind: 'text', key: 'said', label: 'Said' }] },
      },
    });
    await world.machine(ada);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('a record corrected by hand becomes a proposal, that nobody is disturbed for', async () => {
    const id = await filled('Chair');
    expect((await record(id)).values.days).toBe(3);
    await change([{ kind: 'record.update', record: id, values: { days: 5 } }]);
    const sent = world.sent.length;
    await later();
    asked = await until(waiting);
    expect(asked.body).toMatchObject({ skill, title: 'Plan', because: 'Always Days 5.' });
    expect(world.sent.length).toBe(sent);
    const { text, waits, went } = await one();
    expect([text, waits]).toEqual(['Count 3 days.', asked.id]);
    expect(went.now).toEqual({ works: 1, seen: 1, corrected: 1 });
    // The matter is not said to be at work for that.
    const [matter] = (await ada.get(`${home.path}/cases?kind=case`)).body;
    expect(matter.working).toBe(0);
  });

  test('what a reader may not see is not in it, only that there is something', async () => {
    const all = await changed();
    expect(all).toMatchObject({ after: 'Count 3 days.\nAlways Days 5', closed: 0, tried: [] });
    expect(all.corrections).toMatchObject([{ key: 'days', was: 3, now: 5 }]);
    expect((await changed(bob)).corrections).toHaveLength(1);
    const who = { kind: 'one', id: bob.id };
    for (const level of ['none', 'mine']) {
      await ada.put(`${home.path}/rights`, { who, page: model, level });
      expect(await changed(bob)).toMatchObject({ corrections: [], closed: 1 });
    }
    // Nor may he try it, or decide of it.
    const at = `${home.path}/skill-changes/${asked.body.change}/try`;
    expect(code(await bob.post(at))).toEqual([403, 'not_allowed']);
    expect((await bob.post(`${home.path}/requests/${asked.id}`, { do: 'accept' })).status).toBe(
      403,
    );
    expect((await one()).version).toBe(1);
  });

  test('tried on the work of before, the correction is no longer needed', async () => {
    const at = `${home.path}/skill-changes/${asked.body.change}`;
    expect((await ada.post(`${at}/try`)).status).toBe(201);
    expect(code(await ada.post(`${at}/try`))).toEqual([409, 'already_tried']);
    const done = await until(async () => {
      const { tried } = await changed();
      return tried[0].state === 'done' && tried;
    });
    expect(done).toMatchObject([
      { title: 'Chair', compared: [{ key: 'days', was: 3, kept: 5, now: 5, verdict: 'right' }] },
    ]);
    // Bob sees that it was tried, not on what.
    expect((await changed(bob)).tried[0].compared).toEqual([]);
  });

  test('accepted, all who have it follow it; one goes back; each version says who and why', async () => {
    const answer = (given: object) => ada.post(`${home.path}/requests/${asked.id}`, given);
    expect(code(await answer({ do: 'accept', values: { text: 'x', version: 9 } }))).toEqual([
      409,
      'skill_moved',
    ]);
    expect((await answer({ do: 'accept' })).status).toBe(204);
    expect(await one()).toMatchObject({ version: 2, waits: null });
    expect((await record(await filled('Table'))).values.days).toBe(5);
    const at = `${home.path}/skills/${skill}`;
    const past = async () => (await ada.get(`${at}/versions`)).body;
    expect(await past()).toMatchObject([
      { version: 2, because: 'Always Days 5.', actor: { id: ada.id } },
      { version: 1, because: '' },
    ]);
    const back = { version: 1, expect: 2 };
    expect(code(await bob.post(`${at}/restore`, back))).toEqual([403, 'not_allowed']);
    expect(code(await ada.post(`${at}/restore`, { ...back, expect: 1 }))).toEqual([
      409,
      'skill_moved',
    ]);
    expect(code(await ada.post(`${at}/restore`, { version: 8, expect: 2 }))).toEqual([
      404,
      'version_unknown',
    ]);
    expect((await ada.post(`${at}/restore`, back)).body).toMatchObject({
      version: 3,
      text: 'Count 3 days.',
    });
    expect((await past())[0]).toMatchObject({ version: 3, back: 1 });
    // Kept with an older one before one's eyes: refused, nothing is lost.
    const kept = { id: skill, name: 'Plan', text: 'Mine.', expect: 2 };
    expect(code(await ada.post(`${home.path}/skills`, kept))).toEqual([409, 'skill_moved']);
    const lines = (await ada.get(`${home.path}/history`)).body;
    expect(JSON.stringify(lines)).toContain('"back"');
  });

  test('declined with a reason, it stays as it is', async () => {
    const id = await filled('Lamp');
    await change([{ kind: 'record.update', record: id, values: { days: 8 } }]);
    await later();
    asked = await until(waiting);
    const no = { do: 'refuse', text: 'Only this once.' };
    expect((await ada.post(`${home.path}/requests/${asked.id}`, no)).status).toBe(204);
    expect(await one()).toMatchObject({ version: 3, waits: null });
    expect((await changed()).state).toBe('refused');
  });

  test('an agent that knew nothing writes its first skill, that only who manages gives', async () => {
    const lee = (await ada.post(`${home.path}/agents`, { definition: { name: 'Lee' } })).body.id;
    const fields = [
      { kind: 'text', key: 'title', label: 'Name' },
      { kind: 'number', key: 'days', label: 'Days' },
    ];
    const { body } = await change([{ kind: 'model.create', name: 'Parcel', fields }]);
    const parcel = body.effects[0].id;
    await ada.post(`${home.path}/attributions`, {
      definition: {
        name: 'Weigh',
        purpose:
          'DO save_record {"record":"RECORD","values":{"days":2}}\nDO publish_result {"said":"done"}',
        holder: { kind: 'agent', id: lee },
        wake: { start: { on: 'record', model: parcel, change: 'created' } },
        result: { fact: 'weighed', fields: [{ kind: 'text', key: 'said', label: 'Said' }] },
      },
    });
    const made = await change([{ kind: 'record.create', model: parcel, values: { title: 'Box' } }]);
    const { id } = made.body.effects[0];
    await until(async () => (await record(id)).values.days === 2);
    await change([{ kind: 'record.update', record: id, values: { days: 6 } }]);
    await later();
    asked = await until(async () =>
      ((await ada.get(`${home.path}/requests`)).body as any[]).find((r) => r.body.first),
    );
    expect(await changed()).toMatchObject({
      name: 'How to Weigh',
      about: 'For this work: Weigh',
      text: '1. Days 6',
      skill: null,
      state: 'proposed',
      corrections: [{ key: 'days', was: 2, now: 6 }],
    });
    const say = (who: Person, given: object) =>
      who.post(`${home.path}/requests/${asked.id}`, given);
    expect(code(await ada.post(`${home.path}/skill-changes/${asked.body.change}/try`, {}))).toEqual(
      [409, 'nothing_to_try'],
    );
    // Whoever owns the agent is asked, but giving a skill is for who manages.
    await inSystem(world.db, (tx) =>
      tx.query('update requests set person = $2 where id = $1', [asked.id, bob.id]),
    );
    expect(code(await say(bob, { do: 'accept' }))).toEqual([403, 'not_allowed']);
    const values = { name: 'Weigh a parcel', text: '1. Count 6 days.' };
    expect((await say(ada, { do: 'accept', values })).status).toBeLessThan(300);
    const { agents } = (await ada.get(`${home.path}/work`)).body;
    const [given] = agents.find((a: any) => a.id === lee).definition.skills;
    const is = (await ada.get(`${home.path}/skills/${given}`)).body;
    expect(is).toMatchObject({ ...values, about: 'For this work: Weigh', everyone: false });
    expect(await changed()).toMatchObject({ state: 'kept', skill: given });
    const lines = (await ada.get(`${home.path}/history?what=skill`)).body;
    expect(JSON.stringify(lines)).toContain('Weigh a parcel');
  });
});
