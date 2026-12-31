import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createWorld, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('what every answer says', () => {
  let world: World;
  beforeAll(async () => {
    const page = () => new Response('<title>Home</title>', { headers: { 'x-page': 'yes' } });
    world = await createWorld(url!, (path) => (path === '/' ? page() : undefined));
  });
  afterAll(() => world?.stop());

  test('the same protections, on a page, an answer and a refusal', async () => {
    for (const path of ['/', '/health', '/v1/me', '/nothing']) {
      const { headers } = await fetch(world.url + path);
      expect(headers.get('strict-transport-security')).toMatch(/max-age=31536000/);
      expect(headers.get('permissions-policy')).toMatch(/microphone=\(self\).*camera=\(\)/);
      expect(headers.get('x-frame-options')).toBe('DENY');
      expect(headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  test('asking whether it is there answers like reading it, without its body', async () => {
    for (const [path, status] of [
      ['/', 200],
      ['/health', 200],
      ['/v1/me', 401],
      ['/nothing', 404],
    ] as const) {
      const answer = await fetch(world.url + path, { method: 'HEAD' });
      expect([path, answer.status, await answer.text()]).toEqual([path, status, '']);
      expect((await fetch(world.url + path)).status).toBe(status);
    }
  });
});
