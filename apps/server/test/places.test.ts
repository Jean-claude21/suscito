import { inSystem } from '@kete/core';
import { startMachine } from '@suscito/machine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeHost } from './host.ts';
import { createWorld, type Person, standIn, until, type World } from './world.ts';

const admin = process.env.KETE_TEST_DATABASE_URL;

describe.skipIf(!admin)('places', () => {
  let w: World;
  let fake: ReturnType<typeof fakeHost>;
  beforeAll(async () => {
    w = await createWorld(admin!, undefined, (url) => {
      fake = fakeHost(url);
      return {
        sandbox: fake.host,
        sandboxFor: (email) => !email.startsWith('stranger'),
        quiet: 400,
        patience: 3000,
      };
    });
  });
  afterAll(async () => {
    for (const { machine } of fake.up.values()) await machine?.stop();
    await w?.stop();
  });
  const machines = async (p: Person) => (await p.get('/v1/me')).body.machines;
  const deliver = async (door: string, text = 'Hello') =>
    (
      (await (
        await fetch(door, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ from: 'a@client.org', subject: 's', text }),
        })
      ).json()) as { case: string }
    ).case;
  const asked = (p: Person, path: string, id: string) =>
    until(async () =>
      (await p.get(`${path}/cases/${id}`)).body.requests.find(
        (r: { kind: string }) => r.kind === 'action',
      ),
    );
  const program = (token: string, id: string, log: string[]) =>
    startMachine({ server: w.url, token, agents: [standIn({}, id)], log: (l) => log.push(l) });

  it('shares the work between two machines, each piece done once', async () => {
    const p = await w.person('both');
    const c = await w.company(p);
    const [a, b] = await Promise.all(
      ['A', 'B'].map(async (name) => (await p.post('/v1/me/machines', { name })).body),
    );
    const logs: [string[], string[]] = [[], []];
    const one = program(a.token, 'x', logs[0]);
    const two = program(b.token, 'y', logs[1]);
    const cases = await Promise.all([1, 2, 3, 4].map((n) => deliver(c.door, `m${n}`)));
    await Promise.all(cases.map((id) => asked(p, c.path, id)));
    const begun = logs.flat().filter((l) => l.startsWith('begins'));
    expect(new Set(begun).size).toBe(begun.length);
    expect(begun).toHaveLength(8);
    // One leaves: the other goes on alone.
    await one.stop();
    await asked(p, c.path, await deliver(c.door, 'after'));
    await two.stop();
    expect((await machines(p)).map((m: { state: string }) => m.state)).toEqual(['away', 'away']);
  });

  it('thinks only where the agent is tied, and nowhere once that place is gone', async () => {
    const p = await w.person('tied');
    const c = await w.company(p);
    const [a, b] = await Promise.all(
      ['A', 'B'].map(async (name) => (await p.post('/v1/me/machines', { name })).body),
    );
    await p.post(`${c.path}/agents`, {
      id: c.nora.id,
      definition: { ...c.nora.definition, thinks: { place: b.id, program: 'y' } },
    });
    const log: string[] = [];
    const one = program(a.token, 'x', log);
    const id = await deliver(c.door);
    await new Promise((ok) => setTimeout(ok, 700));
    expect(log.filter((l) => l.startsWith('begins'))).toEqual([]);
    const two = program(b.token, 'y', []);
    await asked(p, c.path, id);
    // Removed: its key opens nothing any more, and its program stops by itself.
    expect((await p.delete(`/v1/me/machines/${b.id}`)).status).toBe(204);
    expect(await two.over).toBe('unknown');
    await two.stop();
    const later = await deliver(c.door);
    await new Promise((ok) => setTimeout(ok, 700));
    const { runs } = (await p.get(`${c.path}/cases/${later}`)).body;
    expect(runs.map((r: { state: string }) => r.state)).toEqual(['ready']);
    await one.stop();
  });

  it('keeps the machines of one person from another', async () => {
    const p = await w.person('mine');
    const q = await w.person('theirs');
    const { id } = (await p.post('/v1/me/machines', { name: 'A' })).body;
    for (const answer of [
      await q.delete(`/v1/me/machines/${id}`),
      await q.post(`/v1/me/machines/${id}/key`),
      await q.post(`/v1/me/machines/${id}/sign-in`, { program: 'x' }),
      await q.get(`/v1/me/machines/${id}/sign-in`),
    ])
      expect(answer.status).toBe(404);
    expect(await machines(p)).toHaveLength(1);
  });

  it('gives a sandbox only to who may have one, and only one', async () => {
    const stranger = await w.person('stranger');
    expect((await stranger.get('/v1/me')).body.sandbox).toBe(false);
    expect((await stranger.post('/v1/me/machines', { kind: 'sandbox' })).status).toBe(403);
    const p = await w.person('greedy');
    const asks = await Promise.all(
      [1, 2, 3].map(() => p.post('/v1/me/machines', { kind: 'sandbox' })),
    );
    expect(asks.map((a) => a.status).sort()).toEqual([201, 409, 409]);
    const [box] = await until(async () => {
      const all = await machines(p);
      return all[0].state === 'signed_out' && all;
    });
    await p.delete(`/v1/me/machines/${box.id}`);
    expect(fake.told.at(-1)).toBe('remove');
    expect(await machines(p)).toEqual([]);
  });

  it('signs in by a link and a code, works, sleeps, and wakes for the next message', async () => {
    const p = await w.person('boxed');
    const q = await w.person('nosy');
    const c = await w.company(p);
    const { id } = (await p.post('/v1/me/machines', { kind: 'sandbox' })).body;
    expect((await machines(p))[0].state).toBe('preparing');
    fake.state.signedIn = false;
    const is = (state: string) => until(async () => (await machines(p))[0].state === state);
    await is('signed_out');
    const first = await deliver(c.door);
    const path = `/v1/me/machines/${id}/sign-in`;
    expect((await p.post(path, { program: 'unknown' })).status).toBe(400);
    expect((await p.post(path, { program: 'one' })).status).toBe(204);
    const code = await until(async () => {
      const { body } = await p.get(path);
      return body?.state === 'code' && body;
    });
    expect(code).toMatchObject({ url: 'https://sign-in.example/device', code: 'ABCD-EFGH' });
    expect((await q.get(path)).status).toBe(404);
    // Nothing of it is kept: neither in the base nor in what the server says of itself.
    const { rows } = await w.db.query<{ t: string }>(
      `select query_to_xml('select * from machines', true, false, '')::text as t`,
    );
    expect(rows[0]!.t + w.errors.join()).not.toContain('ABCD-EFGH');
    await until(async () => (await p.get(path)).body.state === 'done');
    await asked(p, c.path, first);
    await is('asleep');
    const woken = fake.told.filter((x) => x === 'wake').length;
    await asked(p, c.path, await deliver(c.door, 'again'));
    expect(fake.told.filter((x) => x === 'wake').length).toBe(woken + 1);
    await is('asleep');
    expect(w.errors).toEqual([]);
  });

  it('makes again what a server left half made', async () => {
    const p = await w.person('half-made');
    fake.state.signedIn = true;
    await inSystem(w.db, (tx) =>
      tx.query(
        `insert into machines (account_id, name, kind, token_hash)
         values ($1, 'Sandbox', 'sandbox', 'lost')`,
        [p.id],
      ),
    );
    const made = fake.told.filter((x) => x === 'create').length;
    await w.places.resume();
    await w.places.resume();
    await until(async () => ['on', 'asleep'].includes((await machines(p))[0].state));
    expect(fake.told.filter((x) => x === 'create').length).toBe(made + 1);
  });

  it('says when a sandbox could not be made', async () => {
    const p = await w.person('unlucky');
    fake.state.broken = true;
    await p.post('/v1/me/machines', { kind: 'sandbox' });
    await until(async () => (await machines(p))[0].state === 'failed');
    fake.state.broken = false;
    expect((await p.delete(`/v1/me/machines/${(await machines(p))[0].id}`)).status).toBe(204);
    w.errors.splice(0);
  });
});
