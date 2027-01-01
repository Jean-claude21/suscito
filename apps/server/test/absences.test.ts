import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('someone is away', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let eve: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const at = (path: string) => `${home.path}/${path}`;
  const day = (shift: number) =>
    new Date(Date.now() + shift * 86_400_000).toLocaleDateString('sv', {
      timeZone: 'Europe/Paris',
    });
  const arrives = async (text: string) => {
    const sent = await fetch(home.door, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'Lea <lea@example.com>', subject: text, text }),
    });
    return ((await sent.json()) as { case: string }).case;
  };
  const askOf = (matter: string) =>
    until(async () =>
      (await ada.get(at('requests'))).body.find(
        (r: any) => r.case === matter && r.kind === 'action',
      ),
    );
  const away = (who: Person, body: object, by = who) =>
    by.put(at(`members/${who.id}/absence`), body);
  const code = (a: any) => [a.status, a.body?.error?.code];
  const inside = <T>(job: Parameters<typeof inSpace<T>>[2]) => inSpace(world.db, home.id, job);

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, eve] = await Promise.all([
      world.person('ada'),
      world.person('bob'),
      world.person('eve'),
    ]);
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.join(home.path, ada, eve, 'reader');
    await world.machine(ada);
  });
  afterAll(() => world?.stop());

  test('1. chooses who, and from when until when', async () => {
    expect(code(await away(ada, { standIn: eve.id }))).toEqual([409, 'bad_replacement']);
    expect(code(await away(ada, { standIn: ada.id }))).toEqual([409, 'bad_replacement']);
    const outside = await world.person('out');
    expect(code(await away(ada, { standIn: outside.id }))).toEqual([409, 'bad_replacement']);
    const wrong = { standIn: bob.id, from: day(3), until: day(1) };
    expect(code(await away(ada, wrong))).toEqual([400, 'bad_days']);
    const past = { standIn: bob.id, until: day(-2) };
    expect(code(await away(ada, past))).toEqual([400, 'bad_days']);
    expect(code(await away(ada, { standIn: bob.id }, bob))).toEqual([403, 'not_allowed']);
    expect(code(await away(outside, { standIn: bob.id }, ada))).toEqual([404, 'not_found']);
    // Later on: nothing moves yet, and it can be given up.
    expect((await away(ada, { standIn: bob.id, from: day(2), until: day(4) })).status).toBe(204);
    expect((await ada.get(at('absence'))).body.own).toMatchObject({ until: day(4), beganAt: null });
    expect((await bob.get(at('absence'))).body.instead).toEqual([]);
    expect((await ada.delete(at(`members/${ada.id}/absence`))).status).toBe(204);
    expect((await ada.get(at('absence'))).body).toEqual({ own: null, instead: [], back: null });
  });

  test('2 to 6. what waits goes over, is decided with both names, and the rest comes back', async () => {
    const [first, second] = await Promise.all([arrives('One table'), arrives('Two tables')]);
    const before = await askOf(first);
    const other = await askOf(second);
    expect([before.person, before.standsFor]).toEqual([ada.id, null]);
    // Asked to who manages about someone else: it does not move.
    await inside((tx) =>
      world.engine.work.askAccess(tx, ada.id, { who: eve.id, page: 'cases', title: '' }),
    );
    expect((await away(ada, { standIn: bob.id, until: day(3) })).status).toBe(204);
    const moved = (await bob.get(at('requests?mine=1'))).body;
    expect(moved.map((r: any) => [r.id, r.standsFor]).sort()).toEqual(
      [
        [before.id, ada.id],
        [other.id, ada.id],
      ].sort(),
    );
    expect((await ada.get(at('requests?mine=1'))).body.map((r: any) => r.kind)).toEqual(['access']);
    expect((await bob.get(at('absence'))).body.instead).toMatchObject([
      { person: ada.id, until: day(3) },
    ]);
    const late = await arrives('Three tables');
    expect(await askOf(late)).toMatchObject({ person: bob.id, standsFor: ada.id });
    expect((await bob.post(at(`requests/${before.id}`), { do: 'accept' })).status).toBe(204);
    const { body: during } = await ada.get(at('absence'));
    expect(during.own.decided.map((r: any) => r.id)).toEqual([before.id]);
    // The last day is over: the alarm of the server does the rest.
    await inside((tx) =>
      tx.query(
        `update absences set begins_at = now() - interval '2 days', ends_at = now() - interval '1 minute'`,
      ),
    );
    await world.engine.start();
    await until(async () => !(await ada.get(at('absence'))).body.own);
    const own = (await ada.get(at('requests?mine=1'))).body.filter((r: any) => r.kind === 'action');
    expect(own.map((r: any) => [r.case, r.standsFor]).sort()).toEqual(
      [
        [second, null],
        [late, null],
      ].sort(),
    );
    const { back } = (await ada.get(at('absence'))).body;
    expect(back.decided).toMatchObject([
      { id: before.id, standsFor: ada.id, answeredBy: { id: bob.id }, answer: { do: 'accept' } },
    ]);
    // Written where it is read.
    await until(async () => (await ada.get(at('history?kind=sent'))).body.lines.length === 1);
    const [sent] = (await ada.get(at('history?kind=sent'))).body.lines;
    expect(sent.sent).toMatchObject({
      to: 'lea@example.com',
      agreed: { id: bob.id },
      standsFor: ada.id,
    });
    expect((await ada.post(at('absence/read'))).status).toBe(204);
    expect((await ada.get(at('absence'))).body.back).toBeNull();
  });

  test('7. decides of the goals of whoever leads, until they are back', async () => {
    const team = await ada.post(at('teams'), {
      definition: {
        name: 'Shop',
        members: [{ kind: 'person', id: ada.id }],
        lead: ada.id,
      },
    });
    expect(team.status).toBe(200);
    const place = { kind: 'team', id: team.body.id };
    const { sightOf } = await import('../src/features/goals/sight.ts');
    const leads = (who: Person) =>
      inside(async (tx) =>
        (await sightOf(tx, world.engine.work, { id: who.id, manages: false, works: true })).leads(
          place as never,
        ),
      );
    expect(await leads(bob)).toBe(false);
    await away(ada, { standIn: bob.id });
    expect(await leads(bob)).toBe(true);
    expect((await ada.delete(at(`members/${ada.id}/absence`))).status).toBe(204);
    expect(await leads(bob)).toBe(false);
  });

  test('8. who stands in goes, or only reads: all of it comes back', async () => {
    const mine = async () =>
      (await ada.get(at('requests?mine=1'))).body.filter((r: any) => r.kind === 'action').length;
    const n = await mine();
    expect(n).toBeGreaterThan(0);
    await away(ada, { standIn: bob.id });
    expect(await mine()).toBe(0);
    await ada.post(at(`members/${bob.id}`), { role: 'reader' });
    expect(await mine()).toBe(n);
    await ada.post(at(`members/${bob.id}`), { role: 'member' });
    await away(ada, { standIn: bob.id });
    expect((await ada.delete(at(`members/${bob.id}`))).status).toBe(204);
    expect(await mine()).toBe(n);
    expect((await ada.get(at('absence'))).body.own).toBeNull();
    expect(world.errors).toEqual([]);
  });
});
