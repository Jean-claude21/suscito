import { randomBytes } from 'node:crypto';
import { CORE_MIGRATIONS, createDatabase, type Database, runMigrations } from '@kete/core';
import {
  createTestDatabase,
  createTestDevice,
  type TestDatabase,
  type TestDevice,
  testDatabaseUrl,
} from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPush, keysFrom, type Push, PUSH_MIGRATIONS } from './index.ts';

const url = testDatabaseUrl();
const secret = randomBytes(32).toString('base64');
const notice = { title: 'T', text: 'Hello é', path: '/c/1', subject: 'talks/1' };

test('the same secret always gives the same keys, another gives others', () => {
  expect(keysFrom(secret)).toEqual(keysFrom(secret));
  expect(keysFrom(secret).open).not.toBe(keysFrom(randomBytes(32).toString('base64')).open);
  expect(Buffer.from(keysFrom(secret).open, 'base64url')).toHaveLength(65);
  expect(() => keysFrom('short')).toThrow();
});

describe.skipIf(!url)('devices', () => {
  let test_: TestDatabase;
  let db: Database;
  let push: Push;
  const open: TestDevice[] = [];
  const device = async () => {
    const d = await createTestDevice();
    open.push(d);
    return d;
  };
  const problems: string[] = [];
  beforeAll(async () => {
    test_ = await createTestDatabase(url!);
    db = createDatabase(test_.url);
    await runMigrations(db, [CORE_MIGRATIONS, PUSH_MIGRATIONS]);
    push = createPush({
      db,
      keys: keysFrom(secret),
      contact: 'mailto:someone@example.org',
      reach: fetch,
      check: (to) => {
        if (to.hostname === '10.0.0.1') throw new Error('refused');
      },
      log: (message) => problems.push(message),
    });
  });
  afterAll(async () => {
    await Promise.all(open.map((d) => d.stop()));
    await db.end();
    await test_.drop();
  });

  test('a notice is sealed for each device, and says who sends it', async () => {
    const [a, b] = [await device(), await device()];
    const one = await push.add('ada', a.subscription, 'Phone');
    await push.add('ada', b.subscription);
    expect(await push.send('ada', notice)).toBe(2);
    expect(a.got[0]!.notice).toEqual(notice);
    expect(b.got).toHaveLength(1);
    expect(a.got[0]!.headers).toMatchObject({ topic: 'talks1', urgency: 'high' });
    expect(a.got[0]!.headers.authorization).toContain(push.key);
    expect(await push.send('ada', notice, one.id)).toBe(1);
    expect([a.got.length, b.got.length]).toEqual([2, 1]);
    expect((await push.devices('ada')).map((d) => d.name)).toEqual(['Phone', '']);
    expect((await push.devices('ada'))[0]!.reached).toBeInstanceOf(Date);
  });

  test('a device tells one person at a time', async () => {
    const d = await device();
    await push.add('bob', d.subscription);
    await push.add('eve', d.subscription);
    expect(await push.send('bob', notice)).toBe(0);
    expect(await push.send('eve', notice)).toBe(1);
    await push.remove('bob', (await push.devices('eve'))[0]!.id);
    expect(await push.devices('eve')).toHaveLength(1);
    await push.remove('eve', d.subscription.endpoint);
    expect(await push.devices('eve')).toHaveLength(0);
  });

  test('one that is gone is forgotten; one that fails for a time is kept', async () => {
    const d = await device();
    await push.add('zoe', d.subscription);
    d.service.answers = 503;
    expect(await push.send('zoe', notice)).toBe(0);
    expect(await push.devices('zoe')).toHaveLength(1);
    expect(problems).toEqual(['notice 503']);
    d.service.answers = 410;
    expect(await push.send('zoe', notice)).toBe(0);
    expect(await push.devices('zoe')).toHaveLength(0);
  });

  test('what is not a device, or is somewhere closed, is refused', async () => {
    const { keys } = (await device()).subscription;
    for (const endpoint of ['file:///etc/passwd', 'nothing', 'https://10.0.0.1/x'])
      await expect(push.add('ada', { endpoint, keys })).rejects.toThrow();
    await expect(push.add('ada', {})).rejects.toThrow('bad_device');
  });

  test('beyond ten, the oldest are forgotten', async () => {
    const { keys } = (await device()).subscription;
    for (let i = 0; i < 12; i++)
      await push.add('max', { endpoint: `https://example.org/${i}`, keys }, String(i));
    const names = (await push.devices('max')).map((d) => d.name);
    expect(names).toHaveLength(10);
    expect(names).toContain('11');
    expect(names).not.toContain('0');
  });
});
