import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, PASSWORD, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('a closed door', () => {
  let world: World;
  beforeAll(async () => {
    world = await createWorld(url!, undefined, { signUpFor: ['ada@example.org'] });
  });
  afterAll(() => world?.stop());
  const enter = (email: string) =>
    world.call('', 'POST', '/auth/sign-up', {
      email,
      name: 'Someone',
      password: PASSWORD,
      confirm: PASSWORD,
      terms: true,
    });

  test('is knocked at: Kete is told and can answer, not without end, and nothing is kept', async () => {
    const knock = (email: string) =>
      world.call('', 'POST', '/auth/invitation', { email, locale: 'en' });
    expect((await knock('Eve@example.org')).status).toBe(204);
    expect(world.sent.at(-1)).toMatchObject({
      to: 'contact@kete.digital',
      replyTo: 'eve@example.org',
      subject: expect.stringContaining('eve@example.org'),
    });
    await knock('eve@example.org');
    const [again, before] = [world.sent.at(-1)!, world.sent.at(-2)!];
    // The same key: the service sends one e-mail for both.
    expect(again.key).toBe(before.key);
    expect((await knock('not an address')).body.error.code).toBe('bad_email');
    await knock('f@example.org');
    await knock('g@example.org');
    expect((await knock('h@example.org')).status).toBe(429);
    const { rows } = await world.db.query(`select 1 from accounts where email = 'eve@example.org'`);
    expect(rows).toEqual([]);
  });
  test('opens to the addresses given and to those a company invites, to no one else', async () => {
    expect((await world.call('', 'GET', '/auth/door')).body).toEqual({ open: false });
    const ada = await world.person('ada');
    const { path } = await world.company(ada);
    const refused = await enter('bob@example.org');
    expect([refused.status, refused.body.error.code]).toEqual([403, 'sign_up_closed']);
    await ada.post(`${path}/members`, { email: 'Bob@example.org', role: 'member' });
    expect((await enter('bob@example.org')).status).toBe(201);
    expect((await enter('carl@example.org')).status).toBe(403);
    // An invitation that has expired opens nothing.
    await ada.post(`${path}/members`, { email: 'carl@example.org', role: 'member' });
    await world.db.query(`select set_config('kete.scope', 'system', false)`);
    await world.db.query(`update invitations set expires_at = now() - interval '1 day'`);
    expect((await enter('carl@example.org')).status).toBe(403);
  });
});
