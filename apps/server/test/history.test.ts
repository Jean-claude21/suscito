import { randomUUID } from 'node:crypto';
import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('what happened', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  let model: string;
  let nora: string;
  const at = (path: string) => `${home.path}/${path}`;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const write = async (who: Person, ...ops: object[]) => {
    const { status, body } = await who.post(at('changes'), { ops });
    expect([status, body.error]).toEqual([200, undefined]);
    return body;
  };
  const create = async (values: object) =>
    (await write(ada, { kind: 'record.create', model, values })).effects[0].id as string;
  /** The agent changes a record, with someone's agreement when it needs one. */
  const agent = (record: string, values: object) =>
    inSpace(world.db, home.id, async (tx) => {
      const { base } = world.engine;
      const change = await base.write(
        tx,
        { level: 'write' },
        {
          actor: { kind: 'agent', id: nora },
          via: 'mcp',
          ops: [{ kind: 'record.update', record, values: values as never }],
        },
      );
      if (change.state === 'applied') return change;
      const by = { kind: 'person', id: ada.id } as const;
      return base.decide(tx, { level: 'manage' }, change.id, { by, accept: true });
    });
  const pages = async (who: Person, query: string) => {
    const lines: any[] = [];
    let next: any = null;
    do {
      const mark = next ? `&at=${encodeURIComponent(next.at)}&id=${next.id}` : '';
      const { status, body } = await who.get(at(`history?${query}${mark}`));
      expect(status).toBe(200);
      lines.push(...body.lines);
      next = body.next;
    } while (next);
    return lines;
  };
  const settings = async () =>
    (await pages(ada, 'kind=settings')).map((l) => [l.setting.what, l.setting.did, l.setting.name]);

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob] = await Promise.all([world.person('ada'), world.person('bob')]);
    home = await world.company(ada);
    nora = home.nora.id;
    await world.join(home.path, ada, bob, 'member');
    model = randomUUID();
    await write(ada, {
      kind: 'model.create',
      id: model,
      name: 'Things',
      fields: [
        { kind: 'text', key: 'title', label: 'Name' },
        { kind: 'text', key: 'place', label: 'Place' },
        { kind: 'choice', key: 'state', label: 'State', options: ['draft', 'sent'] },
      ],
      freeze: { field: 'state', at: ['sent'], open: [] },
    });
  });
  afterAll(() => world?.stop());

  test('9, 10 and 11. everything in one line of time, by page, to whom it is open', async () => {
    for (let i = 0; i < 45; i++) await create({ title: `N${i}` });
    // The same moment for many: nothing is lost nor told twice.
    await inSpace(world.db, home.id, async (tx) => {
      await tx.query(
        `update changes set at = '2026-05-04T10:00:00.5Z' where effects::text like '%"N1%'`,
      );
      await tx.query(`update journal set at = '2026-05-04T10:00:00.5Z' where did = 'made'`);
    });
    const all = await pages(ada, 'kind=all');
    const ids = all.map((l) => l.mark.id);
    expect(new Set(ids).size).toBe(ids.length);
    const { rows } = await inSpace(world.db, home.id, (tx) =>
      tx.query(
        `select (select count(*) from changes)::int + (select count(*) from journal)::int as n`,
      ),
    );
    expect(ids).toHaveLength(rows[0].n);
    expect(all.map((l) => l.mark.at)).toEqual(
      all
        .map((l) => l.mark.at)
        .sort()
        .reverse(),
    );
    expect(new Set(all.map((l) => l.kind))).toEqual(new Set(['change', 'setting']));
    const his = await pages(bob, 'kind=all');
    expect(his.some((l) => l.kind === 'setting')).toBe(false);
    expect(his.some((l) => l.kind === 'change')).toBe(true);
    expect(await pages(bob, 'kind=settings')).toEqual([]);
    await ada.put(at('rights'), { who: { kind: 'one', id: bob.id }, page: model, level: 'none' });
    const less = await pages(bob, 'kind=records');
    expect(less.some((l) => JSON.stringify(l).includes('N3'))).toBe(false);
    await ada.put(at('rights'), { who: { kind: 'one', id: bob.id }, page: model, level: null });
    expect(await pages(ada, 'kind=agents')).toEqual([]);
    expect((await ada.get(at('history?kind=no'))).status).toBe(400);
  });

  test('12. follows the settings, with names and never a key or an address', async () => {
    const said = async (did: () => Promise<any>, ...line: string[]) => {
      const { status } = await did();
      expect(status).toBeLessThan(300);
      expect((await settings())[0]).toEqual(line);
    };
    const { body: max } = await ada.post(at('agents'), { definition: { name: 'Max' } });
    expect((await settings())[0]).toEqual(['agent', 'made', 'Max']);
    const named = { id: max.id, definition: { name: 'Maxim' } };
    await said(() => ada.post(at('agents'), named), 'agent', 'changed', 'Maxim');
    await said(() => ada.delete(at(`agents/${max.id}`)), 'agent', 'removed', 'Maxim');
    const team = { definition: { name: 'Shop', members: [{ kind: 'person', id: bob.id }] } };
    await said(() => ada.post(at('teams'), team), 'team', 'made', 'Shop');
    await said(
      () => ada.put(at(`members/${bob.id}/absence`), { standIn: ada.id }),
      'absence',
      'set',
      'bob',
    );
    await said(() => bob.delete(at(`members/${bob.id}/absence`)), 'absence', 'back', 'bob');
    await said(() => ada.post(at(`members/${bob.id}`), { role: 'admin' }), 'member', 'role', 'bob');
    await ada.post(at(`members/${bob.id}`), { role: 'member' });
    const right = { who: { kind: 'one', id: bob.id }, page: model, level: 'read' };
    await said(() => ada.put(at('rights'), right), 'right', 'set', '');
    const [last] = await pages(ada, 'kind=settings');
    expect(last.setting).toMatchObject({
      actor: { id: ada.id },
      detail: { to: { kind: 'person', name: 'bob' }, page: { name: 'Things' }, level: 'read' },
    });
    await ada.put(at('rights'), { ...right, level: null });
    // Refused: nothing was set.
    const n = (await settings()).length;
    expect((await bob.post(at('agents'), { definition: { name: 'X' } })).status).toBe(403);
    expect(await settings()).toHaveLength(n);
    await ada.post(at('skills'), { definition: {}, name: 'Quote', about: 'When', text: 'secret' });
    await ada.post(at('door'));
    const { rows } = await inSpace(world.db, home.id, (tx) =>
      tx.query(`select coalesce(string_agg(j::text, ' '), '') as whole from journal j`),
    );
    expect(rows[0].whole).not.toMatch(/https?:|secret|token/);
  });

  test('13 to 15. the versions of a record, and going back to one', async () => {
    const id = await create({ title: 'Lamp', place: 'Shelf' });
    await inSpace(world.db, home.id, (tx) =>
      tx.query(`update changes set at = at - interval '1 hour' where effects::text like $1`, [
        `%${id}%`,
      ]),
    );
    await write(ada, { kind: 'record.update', record: id, values: { place: 'Shop' } });
    const { body: all } = await bob.get(at(`records/${id}/versions`));
    expect(all.map((v: any) => v.values.place)).toEqual(['Shelf', 'Shop']);
    const back = (who: Person) => who.post(at(`records/${id}/restore`), { version: all[0].id });
    expect((await back(bob)).body).toMatchObject({ state: 'applied', via: 'back' });
    expect((await ada.get(at(`records/${id}`))).body.values.place).toBe('Shelf');
    await write(ada, { kind: 'record.update', record: id, values: { state: 'sent' } });
    expect(code(await ada.post(at(`records/${id}/restore`), { version: all[1].id }))).toEqual([
      409,
      'record_frozen',
    ]);
  });

  test('16 to 20. goes back on an agent, exactly as it was shown', async () => {
    const since = new Date(Date.now() - 1000).toISOString();
    const one = await create({ title: 'One', place: 'A' });
    const two = await create({ title: 'Two', place: 'A' });
    const three = await create({ title: 'Three', place: 'A' });
    await agent(one, { place: 'B' });
    await agent(two, { title: 'Deux', place: 'B' });
    await write(ada, { kind: 'record.update', record: two, values: { title: 'Second' } });
    const left = await agent(three, { place: 'B' });
    const ask = { agent: nora, since };
    expect((await bob.post(at('history/back'), ask)).status).toBe(403);
    const { body: first } = await ada.post(at('history/back'), ask);
    expect(first.items.map((i: any) => i.how)).toEqual(['whole', 'part', 'whole']);
    expect(first).toMatchObject({ asks: false, more: false, sent: [], off: [] });
    // Someone writes while it is read: nothing is done.
    await write(ada, { kind: 'record.update', record: one, values: { place: 'C' } });
    const late = await ada.post(at('history/back'), { ...ask, seen: first.sign });
    expect(code(late)).toEqual([409, 'changed_since']);
    expect((await ada.get(at(`records/${three}`))).body.values.place).toBe('B');
    const chosen = { ...ask, off: [left.id], ask: true };
    const { body: shown } = await ada.post(at('history/back'), chosen);
    expect(shown.items.map((i: any) => [i.how, i.since?.id])).toEqual([
      ['part', ada.id],
      ['kept', ada.id],
    ]);
    expect(shown.off).toHaveLength(1);
    const done = await ada.post(at('history/back'), { ...chosen, seen: shown.sign });
    expect(done.status).toBe(200);
    const place = async (id: string) => (await ada.get(at(`records/${id}`))).body.values;
    expect(await place(two)).toMatchObject({ title: 'Second', place: 'A' });
    expect(await place(one)).toMatchObject({ place: 'C' });
    expect(await place(three)).toMatchObject({ place: 'B' });
    const { agents } = (await ada.get(at('work'))).body;
    expect(agents.find((a: any) => a.id === nora).definition.access.level).toBe('propose');
    expect((await pages(ada, 'kind=settings'))[0].setting).toMatchObject({
      did: 'taken_back',
      detail: { n: 1, asks: 'yes' },
    });
    expect(world.errors).toEqual([]);
  });
});
