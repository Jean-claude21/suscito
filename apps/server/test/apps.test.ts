import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('apps', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let from: string;
  const empty = async (who: Person, name = 'Fresh') =>
    `/v1/c/${(await who.post('/v1/companies', { name })).body.id}`;
  const all = async (at: string, who = ada) => {
    const [work, models, views, boards, apps] = await Promise.all(
      ['work', 'models', 'views', 'boards', 'apps'].map(
        async (what) => (await who.get(`${at}/${what}`)).body,
      ),
    );
    return { ...work, models, views, boards, installed: apps.installed } as any;
  };
  const ready = async (key: string) => (await ada.get(`${from}/apps/ready/${key}`)).body;
  const code = (a: any) => [a.status, a.body?.error?.code];

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    from = await empty(ada, 'Source');
    await world.join(from, ada, bob, 'member');
    expect((await ada.post(`${from}/apps`, { file: await ready('content-team') })).status).toBe(
      201,
    );
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('every ready application installs in both languages, and holds together', async () => {
    const here = await all(from);
    for (const { key } of (await ada.get(`${from}/apps`)).body.ready)
      for (const locale of ['fr', 'en'] as const) {
        const one = await world.person(`${key}-${locale}`, locale);
        const at = await empty(one);
        const file = (await one.get(`${at}/apps/ready/${key}`)).body;
        expect([key, locale, (await one.post(`${at}/apps`, { file })).status]).toEqual([
          key,
          locale,
          201,
        ]);
        expect((await all(at, one)).views.some((v: any) => v.lost)).toBe(false);
      }
    const contents = here.models.find((m: any) => m.name === 'Contents');
    const [write] = here.attributions;
    expect(write.definition.wake.start.model).toBe(contents.id);
    expect(write.definition.result.fields[0].model).toBe(contents.id);
    const weekly = here.attributions.find((a: any) => a.definition.wake.start?.on === 'time');
    expect(weekly.definition.wake.start.zone).toBe('Europe/Paris');
    expect(here.boards[0].about).toBe(`team:${here.teams[0].id}`);
    expect(here.teams[0].definition.members).toContainEqual({ kind: 'person', id: ada.id });
  });

  test('1, 2 and 3. taken to another company: the same, and nothing of the first', async () => {
    const here = await all(from);
    const contents = here.models.find((m: any) => m.name === 'Contents');
    const iris = here.agents.find((a: any) => a.definition.name === 'Iris');
    await ada.post(`${from}/changes`, {
      ops: [
        {
          kind: 'record.create',
          model: contents.id,
          values: { title: 'Secret plan', state: 'Idea' },
        },
      ],
    });
    // What must stay true travels, unless it names someone of here.
    const calm = {
      key: 'calm',
      name: 'A title is said.',
      hold: [{ field: 'title', is: 'filled' }],
    };
    const hers = {
      key: 'hers',
      name: 'Ada holds them.',
      hold: [{ field: 'who', is: 'any', value: [ada.id] }],
    };
    const { status: ruled } = await ada.post(`${from}/changes`, {
      ops: [{ kind: 'model.update', model: contents.id, rules: [calm, hers] }],
    });
    expect(ruled).toBe(200);
    // Trusted here, on a machine of this company, and with a view of someone's own.
    await ada.post(`${from}/agents`, {
      id: iris.id,
      definition: {
        ...iris.definition,
        rights: { send_message: 'alone' },
        thinks: { program: 'mine' },
        access: { level: 'write', models: { [contents.id]: { hidden: ['remarks'] } } },
      },
    });
    const view = { model: contents.id, where: [{ field: 'who', is: 'equal', value: ada.id }] };
    await ada.post(`${from}/views`, { view: { ...view, name: 'Of Ada' } });
    await ada.post(`${from}/views`, { view: { ...view, name: 'Only mine' }, private: true });

    const { status, body } = await ada.post(`${from}/apps/pack`, {
      name: 'Our way',
      boards: [here.boards[0].id],
      models: here.models.map((m: any) => m.id),
    });
    expect(status).toBe(200);
    const { file } = body;
    const text = JSON.stringify(file);
    const ids = [here.models, here.agents, here.teams, here.views, here.attributions]
      .flat()
      .map((x: any) => x.id);
    for (const word of ['Secret plan', 'Only mine', 'alone@', '"mine"', ada.id, ...ids])
      expect(text).not.toContain(word);

    const at = await empty(ada, 'Target');
    const seen = (await ada.post(`${at}/apps/look`, { file })).body;
    expect(seen.agents.map((a: any) => a.name)).toEqual(['Iris', 'Milo']);
    expect((await ada.post(`${at}/apps`, { file })).status).toBe(201);
    const there = await all(at);
    const shape = (x: any) => ({
      models: x.models.map((m: any) => [m.name, m.fields.length]).sort(),
      agents: x.agents.map((a: any) => a.definition.name).sort(),
      teams: x.teams.map((t: any) => t.definition.name),
      attributions: x.attributions
        .map((a: any) => [a.definition.name, a.definition.result.fact, a.enabled])
        .sort(),
      views: x.views.map((v: any) => [v.view.name, v.view.shape]).sort(),
      boards: x.boards.map((b: any) => [b.name, b.tiles.length]),
    });
    const kept = shape(await all(from));
    kept.views = kept.views.filter(([name]: string[]) => name !== 'Only mine');
    expect(shape(there)).toEqual(kept);
    const again = there.agents.find((a: any) => a.definition.name === 'Iris').definition;
    expect(again.rights).toEqual({});
    expect(again.thinks).toEqual({});
    const theirs = there.models.find((m: any) => m.name === 'Contents').id;
    const { rules } = there.models.find((m: any) => m.id === theirs);
    expect(rules).toEqual([{ ...calm, when: [] }]);
    expect(again.access.models).toEqual({ [theirs]: { hidden: ['remarks'] } });
    // The condition on a person did not travel.
    expect(there.views.find((v: any) => v.view.name === 'Of Ada').view.where).toEqual([]);
    expect((await ada.get(`${at}/changes`)).body.changes?.length ?? 1).toBe(1);
  });

  test('the structure of teams travels: roles, who leads, what is above, and no one by name', async () => {
    const at = await empty(ada, 'Structure');
    await ada.post(`${at}/apps`, { file: await ready('content-team') });
    const { teams, attributions } = await all(at);
    const [team] = teams;
    expect(attributions.map((a: any) => a.team)).toEqual([team.id, team.id, team.id]);
    expect(attributions.every((a: any) => a.role)).toBe(true);
    const above = (
      await ada.post(`${at}/teams`, {
        definition: { name: 'Above', members: [{ kind: 'person', id: ada.id }], lead: ada.id },
      })
    ).body;
    const roles = [
      ...team.definition.roles,
      { id: '33333333-3333-4333-8333-333333333333', name: 'Decides', who: ada.id },
    ];
    const saved = await ada.post(`${at}/teams`, {
      id: team.id,
      parent: above.id,
      definition: { ...team.definition, lead: ada.id, roles },
    });
    expect(saved.status).toBe(200);
    const { file } = (
      await ada.post(`${at}/apps/pack`, { name: 'Two teams', teams: [team.id, above.id] })
    ).body;
    for (const id of [ada.id, team.id, above.id, ...roles.map((r: any) => r.id)])
      expect(JSON.stringify(file)).not.toContain(id);
    const next = await empty(bob, 'Next');
    expect((await bob.post(`${next}/apps`, { file })).status).toBe(201);
    const there = await all(next, bob);
    const named = (name: string) => there.teams.find((g: any) => g.definition.name === name);
    const mine = named(team.definition.name);
    expect(mine.parent).toBe(named('Above').id);
    expect(mine.definition.lead).toBe(bob.id);
    expect(mine.definition.roles.at(-1)).toMatchObject({ name: 'Decides', who: bob.id });
    for (const a of there.attributions) {
      expect(a.team).toBe(mine.id);
      const role = mine.definition.roles.find((r: any) => r.id === a.role);
      expect(role.who).toBe(a.definition.holder.id);
    }
  });

  test('4. a model already here serves when it fits, and is refused when it does not', async () => {
    const at = await empty(ada, 'Reuse');
    const file = await ready('first-loop');
    const [wanted] = file.models;
    const own = '11111111-1111-4111-8111-111111111111';
    const bare = '22222222-2222-4222-8222-222222222222';
    const title = { kind: 'text', key: 'title', label: 'Name' };
    await ada.post(`${at}/changes`, {
      ops: [
        {
          kind: 'model.create',
          id: own,
          name: 'People',
          fields: [...wanted.fields, { kind: 'number', key: 'age', label: 'Age' }],
        },
        { kind: 'model.create', id: bare, name: 'Contacts', fields: [title] },
      ],
    });
    const look = (await ada.post(`${at}/apps/look`, { file })).body;
    expect(look.models[0]).toMatchObject({
      name: 'Contacts 2',
      reused: false,
      fits: [{ id: own, name: 'People' }],
    });
    const bad = await ada.post(`${at}/apps`, { file, reused: { [wanted.id]: bare } });
    expect(code(bad)).toEqual([409, 'model_unfit']);
    expect((await all(at)).agents).toEqual([]);
    const { body } = await ada.post(`${at}/apps`, { file, reused: { [wanted.id]: own } });
    const here = await all(at);
    expect(here.models).toHaveLength(2);
    expect(here.attributions[0].definition.result.fields[1].model).toBe(own);
    // What was there before is not the application's: removing it leaves it.
    await ada.delete(`${at}/apps/${body.id}`);
    expect((await all(at)).models).toHaveLength(2);
  });

  test('5. a damaged file is refused whole', async () => {
    const at = await empty(ada, 'Refuses');
    const file = await ready('content-team');
    const with_ = (change: (f: any) => void) => {
      const copy = structuredClone(file);
      change(copy);
      return copy;
    };
    const stranger = '99999999-9999-4999-8999-999999999999';
    for (const [bad, expected] of [
      ['hello', 'app_broken'],
      [{ ...file, suscito: 2 }, 'app_broken'],
      [with_((f) => (f.models = [])), 'app_broken'],
      [with_((f) => (f.boards[0].tiles[0].view = stranger)), 'app_broken'],
      [with_((f) => (f.attributions[0].definition.holder.id = stranger)), 'app_broken'],
      [with_((f) => (f.attributions[0].definition.wake.facts = ['reply'])), 'app_broken'],
      [
        with_((f) => (f.attributions[0].definition.holder = { kind: 'person', id: bob.id })),
        'app_broken',
      ],
      [with_((f) => f.agents.push(f.agents[0])), 'app_broken'],
      [with_((f) => (f.models[0].fields[1].kind = 'code')), 'bad_request'],
      // Known only once written: the views come last.
      [with_((f) => (f.views[0].view.by = 'nowhere')), 'view_incomplete'],
    ] as const)
      expect((await ada.post(`${at}/apps`, { file: bad })).body.error.code).toBe(expected);
    const { models, agents, installed } = await all(at);
    expect([models, agents, installed]).toEqual([[], [], []]);
    // Only who manages.
    for (const answer of [
      await bob.get(`${from}/apps`),
      await bob.post(`${from}/apps`, { file }),
      await bob.post(`${from}/apps/pack`, { name: 'x' }),
    ])
      expect(answer.status).toBe(403);
  });

  test('6. twice: two applications, whose agents do not wake each other', async () => {
    const at = await empty(ada, 'Twice');
    const file = await ready('first-loop');
    await Promise.all([ada.post(`${at}/apps`, { file }), ada.post(`${at}/apps`, { file })]);
    const { agents, attributions, models, installed } = await all(at);
    expect(installed).toHaveLength(2);
    expect(agents.map((a: any) => a.definition.name).sort()).toEqual([
      'Basile',
      'Basile 2',
      'Nora',
      'Nora 2',
    ]);
    expect(models.map((m: any) => m.name).sort()).toEqual(['Contacts', 'Contacts 2']);
    const wires = attributions.map((a: any) => [
      a.definition.wake.facts[0],
      a.definition.result.fact,
      a.enabled,
    ]);
    expect(wires).toEqual([
      ['message', 'request', true],
      ['request', 'reply', true],
      // Two would answer the same person.
      ['message', 'request_2', false],
      ['request_2', 'reply_2', true],
    ]);
  });

  test('7. removed: what came goes, what holds something stays, and it was said before', async () => {
    const at = await empty(ada, 'Leaves');
    const { body } = await ada.post(`${at}/apps`, { file: await ready('content-team') });
    const contents = (await all(at)).models.find((m: any) => m.name === 'Contents').id;
    await ada.post(`${at}/changes`, {
      ops: [{ kind: 'record.create', model: contents, values: { title: 'Kept', state: 'Idea' } }],
    });
    const before = await all(at);
    const said = (await ada.get(`${at}/apps/${body.id}/removal`)).body;
    expect(await all(at)).toEqual(before);
    expect((await ada.delete(`${at}/apps/${body.id}`)).body).toEqual(said);
    expect(said.stay.map((s: any) => [s.kind, s.name, s.why])).toEqual([
      ['model', 'Contents', 'model_in_use'],
      ['board', 'Contents', 'shows_kept'],
      ...['By state', 'Calendar', 'Ready to publish', 'To correct'].map((name) => [
        'view',
        name,
        'shows_kept',
      ]),
    ]);
    const after = await all(at);
    expect([after.agents, after.teams, after.attributions, after.installed]).toEqual([
      [],
      [],
      [],
      [],
    ]);
    expect(after.models.map((m: any) => m.name)).toEqual(['Contents']);
    expect(after.boards[0].tiles).toHaveLength(4);
    expect(code(await ada.delete(`${at}/apps/${body.id}`))).toEqual([404, 'app_unknown']);
  });

  test('5. a file that is too large is refused before it is read', async () => {
    const file = { ...(await ready('first-loop')), about: 'x'.repeat(2 ** 20) };
    expect(code(await ada.post(`${from}/apps`, { file }))).toEqual([413, 'too_large']);
  });
});
