import { randomUUID } from 'node:crypto';
import { testDatabaseUrl } from '@kete/testing';
import { readSheet } from '../../../packages/base/sheet.ts';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('a table comes in, and goes out', () => {
  let world: World;
  let [ada, bob, eve]: Person[] = [];
  let home: Awaited<ReturnType<World['company']>>;
  const clients = randomUUID();
  const jobs = randomUUID();
  const FIELDS = ['title', 'ref', 'step', 'day', 'price', 'done', 'who', 'client'];
  const COLUMNS = FIELDS.map((field) => ({ field }));
  const ROWS = [
    ['Chêne', 'A1', 'à faire', '04/03/2026', '1 234,50 €', 'oui', 'ada', 'Dupont'],
    ['Hêtre', 'A2', 'Fait', '25/03/2026', '12', 'non', '', ''],
  ];
  const table = (rows: string[][] = ROWS, more: object = {}) => ({
    columns: COLUMNS,
    rows,
    lines: rows.map((_, i) => i + 2),
    by: 'ref',
    lang: 'fr',
    ...more,
  });
  const look = async (body: object, who = ada!) =>
    who.post(`${home.path}/import/${jobs}/look`, body);
  const bring = async (body: object, who = ada!) => who.post(`${home.path}/import/${jobs}`, body);
  const all = async () =>
    (await ada!.post(`${home.path}/records/list`, { model: jobs, limit: 200 })).body.records;
  const change = (op: object, who = ada!) => who.post(`${home.path}/changes`, { ops: [op] });

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all(['ada', 'bob', 'eve'].map((n) => world.person(n)));
    home = await world.company(ada!);
    await world.join(home.path, ada!, bob!, 'reader');
    const title = { kind: 'text', key: 'title', label: 'Nom' };
    for (const op of [
      { kind: 'model.create', id: clients, name: 'Clients', fields: [title] },
      {
        kind: 'model.create',
        id: jobs,
        name: 'Chantiers',
        fields: [
          title,
          { kind: 'text', key: 'ref', label: 'Référence', unique: true },
          { kind: 'choice', key: 'step', label: 'Étape', options: ['À faire', 'Fait'], step: true },
          { kind: 'date', key: 'day', label: 'Jour' },
          { kind: 'money', key: 'price', label: 'Prix', currency: 'EUR' },
          { kind: 'checkbox', key: 'done', label: 'Payé' },
          { kind: 'who', key: 'who', label: 'Suivi par' },
          { kind: 'link', key: 'client', label: 'Client', model: clients },
        ],
      },
      { kind: 'record.create', model: clients, values: { title: 'Dupont' } },
    ])
      expect((await change(op)).status).toBe(200);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('3, 4, 8. what is said is what is done; twice changes nothing; one gesture takes it back', async () => {
    const said = (await look(table())).body;
    expect(said).toMatchObject({ made: 2, changed: 0, same: 0, wrong: [], skip: [] });
    expect(await all()).toEqual([]);
    const { status, body } = await bring(table(ROWS, { name: 'clients.xlsx' }));
    expect([status, body.made, body.changed]).toEqual([200, 2, 0]);
    const [one] = (await all()).filter((r: { title: string }) => r.title === 'Chêne');
    expect(one.values).toMatchObject({
      ref: 'A1',
      step: 'À faire',
      day: '2026-03-04',
      price: { amount: '1234.50', currency: 'EUR' },
      done: true,
      who: ada!.id,
    });
    expect((await look(table())).body).toMatchObject({ made: 0, changed: 0, same: 2 });
    expect((await bring(table())).body.change).toBeUndefined();
    // The history says where it comes from.
    const past = (await ada!.get(`${home.path}/changes?record=${one.id}`)).body.changes;
    expect(past[0]).toMatchObject({ via: 'import', reason: 'clients.xlsx' });

    // An empty cell takes nothing away; what differs is brought up to date, or left when asked.
    const next = [['Chêne', 'a1', 'Fait', '', '', '', '', '']];
    expect((await look(table(next, { over: false }))).body).toMatchObject({ left: 1, changed: 0 });
    const second = (await bring(table(next))).body;
    expect(second).toMatchObject({ made: 0, changed: 1 });
    expect((await all()).find((r: { id: string }) => r.id === one.id).values).toMatchObject({
      step: 'Fait',
      day: '2026-03-04',
    });
    for (const id of [second.change, body.change])
      expect((await ada!.post(`${home.path}/changes/${id}/undo`, {})).status).toBe(200);
    expect(await all()).toEqual([]);
  });

  test('7. what cannot be read is said with its line, and made when asked', async () => {
    const rows = [
      ['Orme', 'B1', 'Perdu', '40/03/2026', 'x', '', 'Zoé', 'Durand'],
      ['', 'B2', '', '', '', '', '', ''],
      ['Orme bis', 'B1', '', '', '', '', '', ''],
      ['Frêne', 'B3', 'Fait', '', '', '', '', 'Durand'],
    ];
    const said = (await look(table(rows))).body;
    expect(said).toMatchObject({ made: 2, skip: [3, 4] });
    expect(said.wrong.map((w: { line: number; why: string }) => [w.line, w.why])).toEqual([
      [2, 'not_an_option'],
      [2, 'unreadable'],
      [2, 'unreadable'],
      [2, 'nobody'],
      [2, 'no_such_record'],
      [3, 'required'],
      [4, 'twice'],
      [5, 'no_such_record'],
    ]);
    expect(said.missing).toMatchObject([
      { field: 'step', names: ['Perdu'], may: true },
      { field: 'client', names: ['Durand'], may: true },
    ]);
    const done = (await bring(table(rows, { adds: true }))).body;
    expect(done).toMatchObject({ made: 2, changed: 0 });
    const { records } = (await ada!.post(`${home.path}/records/list`, { model: clients })).body;
    expect(records.map((r: { title: string }) => r.title).sort()).toEqual(['Dupont', 'Durand']);
    const [orme, frene] = ['Orme', 'Frêne'].map((title) => ({ title }));
    const here = await all();
    const of = (t: { title: string }) =>
      here.find((r: { title: string }) => r.title === t.title).values;
    expect(of(orme!).step).toBe('Perdu');
    expect(of(orme!).client).toBe(of(frene!).client);
    await ada!.post(`${home.path}/changes/${done.change}/undo`, {});
    expect(await all()).toEqual([]);
  });

  test('a line the table refuses stays out, and the others go in', async () => {
    const rule = (rules: object[]) => change({ kind: 'model.update', model: jobs, rules });
    const { status, body } = await rule([
      { key: 'soon', name: 'Trop tôt', hold: [{ field: 'day', is: 'from', value: '2026-01-01' }] },
    ]);
    expect(status, JSON.stringify(body)).toBe(200);
    const rows = [
      ['Vieux', 'C1', '', '01/02/2020', '', '', '', ''],
      ['Neuf', 'C2', '', '01/02/2026', '', '', '', ''],
    ];
    const done = (await bring(table(rows))).body;
    expect(done.made).toBe(1);
    expect(done.wrong).toMatchObject([{ line: 2, why: 'refused', what: 'rule_broken', out: true }]);
    expect((await all()).map((r: { title: string }) => r.title)).toEqual(['Neuf']);
    await ada!.post(`${home.path}/changes/${done.change}/undo`, {});
    await rule([]);
  });

  test('9. what goes out follows what is shown, and comes back unchanged', async () => {
    await bring(table([...ROWS, ['=1+1; "x"', 'D3', '', '', '-3,5', '', '', '']]));
    const out = async (body: object) =>
      (await ada!.post(`${home.path}/export/${jobs}`, body)).body as { csv: string; n: number };
    const { csv, n } = await out({
      lang: 'fr',
      fields: ['title', 'price', 'who'],
      order: { by: 'title', down: true },
      where: [{ field: 'day', is: 'filled' }],
    });
    expect(n).toBe(2);
    expect(csv).toBe('\uFEFFNom;Prix (EUR);Suivi par\r\nHêtre;12,00;\r\nChêne;1234,50;ada\r\n');
    for (const lang of ['fr', 'en']) {
      const sheet = readSheet((await out({ lang })).csv)!;
      expect(sheet.head).toHaveLength(8);
      const again = (await look(table(sheet.rows, { lang }))).body;
      expect(again).toMatchObject({ made: 0, changed: 0, same: 3, wrong: [] });
    }
  });

  test('11. who only reads brings nothing in; a hidden field neither enters nor leaves', async () => {
    expect((await look(table(), bob!)).status).toBe(403);
    expect((await bring(table(), bob!)).status).toBe(403);
    expect((await look(table(), eve!)).status).toBe(404);
    expect((await bob!.post(`${home.path}/export/${jobs}`, {})).body.n).toBe(3);
    expect(
      (await look({ ...table(), columns: [...COLUMNS.slice(1), { field: 'nope' }] })).status,
    ).toBe(400);
    expect(
      (await look({ ...table(), columns: [COLUMNS[0], COLUMNS[0]], by: 'title' })).status,
    ).toBe(422);
  });

  test('12. a thousand lines are weighed in less than three seconds', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => [
      `Ligne ${i}`,
      `Z${i}`,
      'Fait',
      '04/03/2026',
      `${i},50`,
      'x',
      'ada',
      'Dupont',
    ]);
    const began = Date.now();
    expect((await look(table(rows))).body.made).toBe(1000);
    expect(Date.now() - began).toBeLessThan(3000);
  });
});
