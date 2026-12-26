import { randomUUID } from 'node:crypto';
import { createTestDatabase, testDatabaseUrl } from '@kete/testing';
import { describe, expect, it } from 'vitest';
import {
  bypassesRowLevelSecurity,
  CORE_MIGRATIONS,
  createDatabase,
  inSpace,
  inSystem,
  KeteError,
  runMigrations,
  toErrorBody,
} from './index.ts';

const url = testDatabaseUrl();

it('never shows the message of an unknown error', () => {
  expect(toErrorBody(new Error('password=1')).body).toEqual({ error: { code: 'internal' } });
  expect(toErrorBody(new KeteError('gone', 404)).status).toBe(404);
});

describe.skipIf(!url)('database', () => {
  it('scopes a transaction and forgets the scope after', async () => {
    const test = await createTestDatabase(url!);
    const db = createDatabase(test.url);
    try {
      expect(await runMigrations(db, [CORE_MIGRATIONS])).toHaveLength(2);
      expect(await runMigrations(db, [CORE_MIGRATIONS])).toEqual([]);
      expect(await bypassesRowLevelSecurity(db)).toBe(false);
      const space = randomUUID();
      const read = 'select kete_space() as space, kete_system() as system';
      expect((await inSpace(db, space, (tx) => tx.query(read))).rows[0]).toEqual({
        space,
        system: false,
      });
      expect((await inSystem(db, (tx) => tx.query(read))).rows[0]).toEqual({
        space: null,
        system: true,
      });
      expect((await db.query(read)).rows[0]).toEqual({ space: null, system: false });
    } finally {
      await db.end();
      await test.drop();
    }
  });
});
