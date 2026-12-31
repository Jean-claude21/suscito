import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countRows, createCopies, drawKeys, putBack } from '@kete/copies';
import { createDatabase, runMigrations } from '@kete/core';
import { diskStore } from '@kete/files';
import { createTestDatabase, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MIGRATIONS } from '../src/migrations.ts';
import { createServer } from '../src/server.ts';
import { createWorld, PASSWORD, type World } from './world.ts';

const url = testDatabaseUrl();
describe.skipIf(!url)('the copy of the night', () => {
  let world: World;
  let dir: string;
  beforeAll(async () => {
    world = await createWorld(url!);
    dir = await mkdtemp(join(tmpdir(), 'suscito-copies-'));
  });
  afterAll(async () => {
    await world?.stop();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  test('put back in an empty database, the application starts on it and finds its people', async () => {
    const ada = await world.person('ada');
    const { path } = await world.company(ada, 'Kept');
    const { seals, opens } = drawKeys();
    const copies = createCopies({ url: world.ownerUrl, dir, seals, log: () => {} });
    await world.engine.settle();
    const file = await copies.make();
    const before = await countRows(world.ownerUrl);

    const empty = await createTestDatabase(url!);
    const owner = createDatabase(empty.ownerUrl);
    const db = createDatabase(empty.url);
    try {
      expect(await putBack({ file, opens, url: empty.ownerUrl })).toEqual(before);
      expect(await runMigrations(owner, MIGRATIONS)).toEqual([]);
      const { app, engine } = createServer({
        db,
        copies,
        mailer: { send: async () => {} },
        store: diskStore(dir),
        publicUrl: 'http://localhost',
        version: 'back',
        secretsKey: Buffer.alloc(32, 'k').toString('base64'),
        log: () => {},
      });
      await engine.start();
      const signed = await app.request('/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: ada.email, password: PASSWORD }),
      });
      expect(signed.status).toBe(200);
      const cookie = signed.headers.get('set-cookie')!.split(';')[0]!;
      for (const what of ['/work', '/models']) {
        const there = await app.request(path + what, { headers: { cookie } });
        expect([what, there.status]).toEqual([what, 200]);
        expect(await there.json()).toEqual((await ada.get(path + what)).body);
      }
      const health = await app.request('/health/copies');
      expect([health.status, ((await health.json()) as { ok: boolean }).ok]).toEqual([200, true]);
      engine.stop();
      await engine.settle();
    } finally {
      await owner.end();
      await db.end();
      await empty.drop();
    }
  });

  test('without a recent copy, whoever watches is told', async () => {
    expect((await fetch(`${world.url}/health/copies`)).status).toBe(503);
  });
});
