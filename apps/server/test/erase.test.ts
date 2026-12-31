import { inSystem } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, PASSWORD, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('ending a company, leaving for good', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  const code = (a: { status: number; body: { error?: { code: string } } }) => [
    a.status,
    a.body?.error?.code,
  ];
  /** Every table where this is still written, whatever the column. */
  const traces = (what: string) =>
    inSystem(world.db, async (tx) => {
      const { rows } = await tx.query<{ name: string }>(
        `select tablename as name from pg_tables where schemaname = 'public' order by 1`,
      );
      const found: string[] = [];
      for (const { name } of rows)
        if (
          (await tx.query(`select 1 from ${name} t where t::text like $1 limit 1`, [`%${what}%`]))
            .rowCount
        )
          found.push(name);
      return found;
    });
  const company = async (who: Person, name: string) =>
    (await who.post('/v1/companies', { name })).body.id as string;

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada', 'fr');
    bob = await world.person('bob', 'en');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('a company full of everything leaves nothing, and touches no other', async () => {
    const [id, other] = [await company(ada, 'Good meals'), await company(ada, 'Workshop')];
    for (const [at, model] of [
      [id, 'meals'],
      [other, 'craft'],
    ])
      expect(
        (await ada.post(`/v1/c/${at}/company-models/${model}`, { answers: {}, sample: true }))
          .status,
      ).toBe(201);
    await world.join(`/v1/c/${id}`, ada, bob, 'member');
    const room = await ada.post(`/v1/c/${id}/company-models/solo`, { answers: {}, sample: true });
    expect(room.status).toBe(201);
    expect((await traces(id)).length).toBeGreaterThan(12);
    const before = await count(other);

    expect(code(await bob.post(`/v1/c/${id}/erase`, { name: 'Good meals' }))).toEqual([
      403,
      'not_allowed',
    ]);
    expect(code(await ada.post(`/v1/c/${id}/erase`, { name: 'Good' }))).toEqual([
      400,
      'name_differs',
    ]);
    expect((await ada.get(`/v1/c/${id}/models`)).status).toBe(200);

    expect((await ada.post(`/v1/c/${id}/erase`, { name: 'Good meals' })).status).toBe(204);
    expect(await traces(id)).toEqual([]);
    expect(await count(other)).toEqual(before);
    expect((await ada.get(`/v1/c/${id}/models`)).status).toBe(404);
    await until(async () =>
      world.sent.some((m) => m.to === bob.email && /no longer/.test(m.subject)),
    );
    expect(world.sent.some((m) => m.to === ada.email && /n’est plus/.test(m.subject))).toBe(false);
  });
  const count = (space: string) =>
    inSystem(world.db, async (tx) => {
      const all: Record<string, number> = {};
      for (const table of [
        'records',
        'models',
        'agents',
        'attributions',
        'goals',
        'apps',
        'journal',
      ])
        all[table] = (
          await tx.query(`select 1 from ${table} where space_id = $1`, [space])
        ).rowCount!;
      return all;
    });

  test('a company takes another name', async () => {
    const id = await company(bob, 'Before');
    expect(code(await bob.post(`/v1/c/${id}/name`, { name: ' ' }))).toEqual([400, 'bad_name']);
    expect((await bob.post(`/v1/c/${id}/name`, { name: 'After' })).status).toBe(204);
    expect((await bob.get('/v1/me')).body.companies.at(-1).name).toBe('After');
    expect((await bob.post(`/v1/c/${id}/erase`, { name: 'After' })).status).toBe(204);
  });

  test('an account waits for what leans on it, then goes, and what it wrote stays', async () => {
    const eve = await world.person('eve', 'fr');
    const shared = await company(ada, 'Shared');
    await world.join(`/v1/c/${shared}`, ada, eve, 'member');
    const mine = await company(eve, 'Mine');
    const holds = async () => (await eve.get('/v1/me/holds')).body;
    expect(await holds()).toEqual([
      { company: mine, name: 'Mine', why: 'last_admin', alone: true },
    ]);
    expect(code(await eve.post('/v1/me/erase', { password: 'not this one' }))).toEqual([
      400,
      'wrong_password',
    ]);
    expect(code(await eve.post('/v1/me/erase', { password: PASSWORD }))).toEqual([
      409,
      'account_held',
    ]);
    await eve.post(`/v1/c/${mine}/erase`, { name: 'Mine' });
    expect(await holds()).toEqual([]);

    const made = await ada.post(`/v1/c/${shared}/changes`, {
      ops: [
        {
          kind: 'model.create',
          name: 'Things',
          fields: [{ kind: 'text', key: 'title', label: 'Name' }],
        },
      ],
    });
    expect(made.status).toBe(200);
    const model = (await ada.get(`/v1/c/${shared}/models`)).body[0].id;
    const wrote = await eve.post(`/v1/c/${shared}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title: 'By Eve' } }],
    });
    expect((await eve.post('/v1/me/erase', { password: PASSWORD })).status).toBe(204);
    expect(await traces(eve.email)).toEqual([]);
    expect((await eve.get('/v1/me')).status).toBe(401);
    expect(
      (await ada.get(`/v1/c/${shared}/records/${wrote.body.effects[0].id}`)).body.values.title,
    ).toBe('By Eve');
    expect(
      (await ada.get(`/v1/c/${shared}/members`)).body.map((m: { name: string }) => m.name),
    ).toEqual(['ada']);
    await until(async () =>
      world.sent.some((m) => m.to === eve.email && /supprimé/.test(m.subject)),
    );
    // The address is free again.
    expect((await world.person('eve', 'fr')).id).not.toBe(eve.id);
  });
});
