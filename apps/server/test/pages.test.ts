/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase, runMigrations } from '@kete/core';
import { createTestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { appFrom } from '../src/features/apps/index.ts';
import { MIGRATIONS } from '../src/migrations.ts';
import { fakeReader } from './reader.ts';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();

test('what a small model proposes becomes a whole application, or leaves out what means nothing', () => {
  const file = appFrom(
    {
      language: 'fr',
      name: 'Achats',
      about: 'Ce qui est commandé',
      icon: 'rocket',
      tables: [
        {
          name: 'Commandes',
          fields: [
            { name: 'Nom', kind: 'text' },
            { name: 'État', kind: 'steps', options: ['À faire', 'Reçu', 'Reçu'] },
            { name: 'Chez', kind: 'link', to: 'fournisseurs' },
            { name: 'Où', kind: 'link', to: 'Nulle part' },
            { name: 'Jour', kind: 'date' },
            { name: 'Bizarre', kind: 'hologram' },
          ],
        },
        { name: 'Fournisseurs', fields: [] },
        { name: 'commandes', fields: [] },
      ],
      pages: [
        { name: 'Accueil', aim: 'home', table: 'Commandes' },
        { name: 'Planning', aim: 'plan', table: 'Commandes' },
        { name: 'Qui', aim: 'list', table: 'Fournisseurs' },
      ],
    },
    'fr',
  );
  expect(file.icon).toBe('box');
  expect(file.models.map((m) => m.name)).toEqual(['Commandes', 'Fournisseurs']);
  // Every record has a name already; a link to nothing is only words.
  expect(file.models[0]!.fields.map((f) => [f.label, f.kind])).toEqual([
    ['Nom', 'text'],
    ['État', 'choice'],
    ['Chez', 'link'],
    ['Où', 'text'],
    ['Jour', 'date'],
    ['Bizarre', 'text'],
  ]);
  // One date is not a start and an end: the page is a list rather than nothing.
  expect(file.pages.map((p) => [p.name, p.aim])).toEqual([
    ['Accueil', 'home'],
    ['Planning', 'list'],
    ['Qui', 'list'],
  ]);
});

describe.skipIf(!url)('pages', () => {
  let world: World;
  let ada: Person;
  let bea: Person;
  let c: string;
  let id: string;
  let models: any[];
  const menu = async (who = ada) => (await who.get(`${c}/menu`)).body;
  const app = async () => (await ada.get(`${c}/apps/${id}`)).body;
  const change = async (what: object, who = ada) => who.post(`${c}/apps/${id}/change`, what);
  const named = (name: string) => models.find((m) => m.name === name).id as string;
  const names = async (who = ada) =>
    (await menu(who)).apps.find((a: any) => a.id === id)?.pages.map((p: any) => p.name);
  const right = (who: object, page: string, level: string | null) =>
    ada.put(`${c}/rights`, { who, page, level });
  const code = (a: any) => [a.status, a.body?.error?.code];

  beforeAll(async () => {
    world = await createWorld(url!, undefined, { reader: fakeReader().reader });
    [ada, bea] = await Promise.all([world.person('ada'), world.person('bea')]);
    c = `/v1/c/${(await ada.post('/v1/companies', { name: 'Works' })).body.id}`;
    await world.join(c, ada, bea, 'member');
    const file = (await ada.get(`${c}/apps/ready/events`)).body;
    id = (await ada.post(`${c}/apps`, { file, open: false })).body.id;
    models = (await ada.get(`${c}/models`)).body;
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('made here, it is seen by who manages and by its own agents, until it is opened', async () => {
    expect(await names()).toEqual(['Calendar', 'Events', 'Preparations', 'Pictures']);
    expect((await menu(bea)).apps).toEqual([]);
    const zoe = (await ada.get(`${c}/work`)).body.agents[0].id;
    const agents = (await ada.get(`${c}/rights/of/${zoe}`)).body;
    for (const m of models) {
      expect(agents.find((p: any) => p.page === m.id).level).toBe('write');
      await right({ kind: 'one', id: bea.id }, m.id, 'write');
    }
    expect(await names(bea)).toEqual(['Calendar', 'Events', 'Preparations', 'Pictures']);
    // Page by page: what is closed is neither shown nor served.
    await right({ kind: 'one', id: bea.id }, named('Preparations'), 'none');
    expect(await names(bea)).toEqual(['Calendar', 'Events', 'Pictures']);
    expect((await menu(bea)).apps[0].models).toEqual([named('Coming dates')]);
  });

  test('one adds, names, arranges, hides and takes off; what was taken off comes back in its place', async () => {
    const added = await change({
      do: 'page.add',
      name: 'Figures',
      aim: 'results',
      model: named('Coming dates'),
    });
    expect(added.status).toBe(200);
    const { page } = added.body;
    const last = (await app()).pages.at(-1);
    expect(last).toMatchObject({ id: page, name: 'Figures', aim: 'results', lost: false });
    const board = (await ada.get(`${c}/boards`)).body.find((b: any) => b.id === last.board);
    expect(board.tiles.length).toBeGreaterThan(2);
    const [first, second] = (await app()).pages;
    await change({ do: 'page.set', page: first.id, name: 'Agenda' });
    // One forgotten in the order stays, after the others.
    await change({ do: 'page.order', pages: [second.id, page, first.id] });
    expect(await names()).toEqual(['Events', 'Figures', 'Agenda', 'Preparations', 'Pictures']);
    await change({ do: 'page.set', page: second.id, out: true });
    expect((await app()).pages[0].out).toBe(true);
    await change({ do: 'page.remove', page });
    expect(await names()).toEqual(['Events', 'Agenda', 'Preparations', 'Pictures']);
    await change({ do: 'page.back', page });
    expect(await names()).toEqual(['Events', 'Figures', 'Agenda', 'Preparations', 'Pictures']);
    expect(code(await change({ do: 'page.back', page }))).toEqual([404, 'page_unknown']);
  });

  test('what a model does not allow is refused, with what is missing; so is an empty menu', async () => {
    const add = (aim: string, model?: string) => change({ do: 'page.add', name: 'X', aim, model });
    const bad = await add('plan', named('Preparations'));
    expect([...code(bad), bad.body.error.details]).toEqual([
      422,
      'page_unfit',
      { missing: 'dates' },
    ]);
    expect((await add('gallery', named('Preparations'))).body.error.details).toEqual({
      missing: 'picture',
    });
    expect((await add('list')).body.error.details).toEqual({ missing: 'model' });
    expect((await add('home')).status).toBe(200);
    const { pages } = await app();
    const answers = [];
    for (const p of pages) answers.push(await change({ do: 'page.set', page: p.id, out: true }));
    expect(code(answers.at(-1))).toEqual([409, 'last_page']);
    for (const p of pages) await change({ do: 'page.set', page: p.id, out: false });
  });

  test('a table added comes with its page, open to the same people', async () => {
    const { body } = await change({ do: 'table.add', name: 'Guests', steps: true });
    expect(await names(bea)).toContain('Guests');
    const { records, models: used } = await app();
    expect(used).toContain(body.model);
    expect(records[body.model]).toBe(0);
    const made = (await ada.get(`${c}/models`)).body.find((m: any) => m.id === body.model);
    expect(made.fields.map((f: any) => f.key)).toEqual(['title', 'step', 'who', 'day']);
  });

  test('a view made on a page stays on it; one for oneself is seen by nobody else', async () => {
    const page = (await app()).pages.find((p: any) => p.name === 'Events');
    const on = { app: id, page: page.id };
    const view = { name: 'Confirmed', model: page.model, shape: 'table' };
    const all = (await bea.post(`${c}/views`, { view, on })).body.id;
    const own = (
      await bea.post(`${c}/views`, { view: { ...view, name: 'Mine' }, private: true, on })
    ).body.id;
    const seen = async (who: Person) =>
      (await menu(who)).apps[0].pages.find((p: any) => p.id === page.id).views;
    expect(await seen(bea)).toEqual([all, own]);
    expect(await seen(ada)).toEqual([all]);
    // Changing the page does not lose what who manages does not see.
    await change({ do: 'page.set', page: page.id, name: 'Every event' });
    expect(await seen(bea)).toEqual([all, own]);
  });

  test('filters are kept at hand on a page for everyone, by who manages; they travel with it', async () => {
    const page = (await app()).pages.find((p: any) => p.name === 'Every event');
    const where = [{ field: 'step', is: 'any', value: ['Planned'] }];
    const mine = [{ field: 'who', is: 'equal', value: bea.id }];
    const one = { id: crypto.randomUUID(), name: 'To hold', where };
    const set = (quick: object[], who = ada, at = page.id) =>
      change({ do: 'page.set', page: at, quick }, who);
    expect((await set([one], bea)).status).toBe(403);
    expect((await set([{ ...one, where: [{ field: 'gone', is: 'filled' }] }])).status).toBe(400);
    expect((await set([{ ...one, name: ' ' }])).status).toBe(400);
    const { pages } = await app();
    const board = pages.find((p: any) => p.board);
    if (board) expect(code(await set([one], ada, board.id))).toEqual([422, 'page_unfit']);
    expect((await set([one, { ...one, id: crypto.randomUUID(), where: mine }])).status).toBe(200);
    const seen = (await menu(bea)).apps[0].pages.find((p: any) => p.id === page.id);
    expect(seen.quick.map((q: any) => q.name)).toEqual(['To hold', 'To hold']);
    // Another change of the page leaves them; a file never carries the one that names somebody.
    await change({ do: 'page.set', page: page.id, name: 'Every event' });
    const { file } = (await ada.post(`${c}/apps/pack`, { name: 'G', app: id })).body;
    const packed = file.pages.find((p: any) => p.name === 'Every event');
    expect(packed.quick).toMatchObject([{ name: 'To hold', where }]);
    expect(packed.quick[0].id).not.toBe(one.id);
    await set([]);
    expect((await app()).pages.find((p: any) => p.id === page.id).quick).toEqual([]);
  });

  test('what it is: a name, a sentence, an icon, who holds it; only for who manages', async () => {
    const zoe = (await ada.get(`${c}/work`)).body.agents[0].id;
    await change({ do: 'app.set', name: 'Gatherings', icon: 'flag', holder: zoe });
    expect((await menu()).apps[0]).toMatchObject({ name: 'Gatherings', icon: 'flag', holder: zoe });
    expect(code(await change({ do: 'app.set', holder: crypto.randomUUID() }))[0]).toBe(404);
    for (const a of [
      await change({ do: 'app.set', name: 'Hers' }, bea),
      await bea.get(`${c}/apps/${id}`),
      await bea.post(`${c}/apps/${id}/gone`, { gone: true }),
    ])
      expect(a.status).toBe(403);
  });

  test('its pages leave, its records stay, and one gesture brings it back, pins included', async () => {
    const event = { kind: 'record.create', model: named('Coming dates') };
    await ada.post(`${c}/changes`, {
      ops: [{ ...event, values: { title: 'Fair', step: 'Planned' } }],
    });
    const [first] = (await menu(bea)).apps[0].pages;
    expect((await bea.put(`${c}/menu/pins/app/${id}`)).status).toBe(204);
    expect((await bea.put(`${c}/menu/pins/page/${first.id}`)).status).toBe(204);
    const before = await menu(bea);
    expect(before.pins.map((p: any) => p.kind)).toEqual(['app', 'page']);
    expect((await ada.post(`${c}/apps/${id}/gone`, { gone: true })).status).toBe(204);
    expect(await menu(bea)).toMatchObject({ apps: [], pins: [] });
    expect((await ada.get(`${c}/models`)).body).toHaveLength(models.length + 1);
    expect(code(await change({ do: 'app.set', name: 'X' }))).toEqual([404, 'app_unknown']);
    expect((await ada.post(`${c}/apps/${id}/gone`, { gone: false })).status).toBe(204);
    expect(await menu(bea)).toEqual(before);
  });

  test('exported and installed elsewhere: the same pages, and the rights of its teams alone', async () => {
    const zoe = (await ada.get(`${c}/work`)).body.agents[0].id;
    const packed = await ada.post(`${c}/apps/pack`, { name: 'Gatherings', app: id, agents: [zoe] });
    expect(packed.status).toBe(200);
    const { file } = packed.body;
    expect(JSON.stringify(file)).not.toContain(bea.id);
    expect(file.rights.every((r: any) => r.who.kind === 'agent')).toBe(true);
    const there = `/v1/c/${(await bea.post('/v1/companies', { name: 'Else' })).body.id}`;
    const look = (await bea.post(`${there}/apps/look`, { file })).body;
    expect(look.holder).toBe('Zoé');
    const without = [look.pages.at(-1).id];
    expect((await bea.post(`${there}/apps`, { file, without, name: 'Ours' })).status).toBe(201);
    const [ours] = (await bea.get(`${there}/menu`)).body.apps;
    expect(ours).toMatchObject({ name: 'Ours', icon: 'flag' });
    const shape = (pages: any[]) => pages.map((p) => [p.name, p.aim, p.out]);
    expect(shape(ours.pages)).toEqual(shape((await menu()).apps[0].pages).slice(0, -1));
    // A page that would look through the view of another table.
    const bad = structuredClone(file);
    bad.pages.find((p: any) => p.aim === 'list').views = [
      file.views.find(
        (v: any) => v.view.model !== bad.pages.find((p: any) => p.aim === 'list').model,
      ).id,
    ];
    expect(code(await bea.post(`${there}/apps`, { file: bad }))).toEqual([422, 'app_broken']);
  });

  test('a sentence is proposed, never made; nobody else may ask', async () => {
    const said = 'Our wood: what is ordered';
    const { status, body } = await ada.post(`${c}/drafts`, { what: 'app', said });
    expect(status).toBe(200);
    expect(body).toMatchObject({ suscito: 1, name: 'Our wood' });
    expect((await menu()).apps).toHaveLength(1);
    expect((await ada.post(`${c}/apps/look`, { file: body })).status).toBe(200);
    expect(code(await bea.post(`${c}/drafts`, { what: 'app', said }))).toEqual([
      403,
      'not_allowed',
    ]);
  });
});

describe.skipIf(!url)('a company from before pages', () => {
  test('its boards and its tables are pages, each once, and nothing is lost', async () => {
    const base = await createTestDatabase(url!);
    const db = createDatabase(base.ownerUrl);
    const old = await mkdtemp(join(tmpdir(), 'before-'));
    try {
      const mine = MIGRATIONS.find((m) => m.scope === 'app')!;
      await cp(mine.dir, old, { recursive: true });
      for (const f of await readdir(old)) if (f >= '0013') await rm(join(old, f));
      const before = MIGRATIONS.map((m) => (m === mine ? { ...m, dir: old } : m));
      await runMigrations(db, before);
      const one = async (sql: string, values: unknown[] = []) =>
        (await db.query<{ id: string }>(`${sql} returning id`, values)).rows[0]!.id;
      const [works, english] = [
        await one(`insert into companies (name) values ('Works')`),
        await one(`insert into companies (name) values ('Empty')`),
      ];
      const ada = await one(
        `insert into accounts (email, name, password_hash, locale, terms_version, terms_accepted_at) values ('a@x.org', 'Ada', 'x', 'fr', '1', now())`,
      );
      await db.query(`insert into members values ($1, $2, 'admin'), ($3, $2, 'admin')`, [
        works,
        ada,
        english,
      ]);
      const model = (name: string) =>
        one(`insert into models (space_id, name, fields) values ($1, $2, '[]')`, [works, name]);
      const [taken, loose] = [await model('Contents'), await model('Clients')];
      const view = await one(
        `insert into views (space_id, model_id, definition, owner, position)
         values ($1, $2, '{}', $3, 1)`,
        [works, taken, ada],
      );
      const board = (name: string, position: number) =>
        one(
          `insert into boards (space_id, name, tiles, owner, position)
           values ($1, $2, '[]', $3, $4)`,
          [works, name, ada, position],
        );
      const [theirs, week, month] = [
        await board('B', 1),
        await board('Week', 2),
        await board('Month', 3),
      ];
      const made = [
        { kind: 'model', id: taken },
        { kind: 'agent', id: ada },
        { kind: 'board', id: theirs },
        { kind: 'board', id: crypto.randomUUID() },
      ];
      await db.query(
        `insert into apps (space_id, name, made, installed_by) values ($1, 'Content', $2, $3)`,
        [works, JSON.stringify(made), ada],
      );
      const since = (await readdir(mine.dir)).filter((f) => f >= '0013').map((f) => `app/${f}`);
      expect(await runMigrations(db, MIGRATIONS)).toEqual(since.sort());
      const { rows } = await db.query<any>(
        'select name, icon, made, pages from apps order by name',
      );
      expect(rows.map((r: any) => [r.name, r.icon, r.made.length])).toEqual([
        ['Content', 'box', 4],
        ['Nos données', 'table', 0],
      ]);
      expect(rows[0].pages).toMatchObject([
        { name: 'B', aim: 'home', board: theirs },
        { name: 'Contents', aim: 'list', model: taken, views: [view], out: false },
      ]);
      expect(rows[1].pages).toMatchObject([
        { name: 'Week', aim: 'home', board: week },
        { name: 'Month', aim: 'results', board: month },
        { name: 'Clients', aim: 'list', model: loose, views: [] },
      ]);
    } finally {
      await db.end();
      await base.drop();
      await rm(old, { recursive: true, force: true });
    }
  });
});
