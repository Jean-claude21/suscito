export { createTestDevice, type TestDevice } from './device.ts';
export { createTestDatabase, type TestDatabase } from './database.ts';

/**
 * The server where tests create throwaway databases. In CI its absence is an error: tests that need
 * a database must never be skipped there without anyone noticing.
 */
export function testDatabaseUrl(): string | undefined {
  const url = process.env.KETE_TEST_DATABASE_URL;
  if (!url && process.env.CI) throw new Error('KETE_TEST_DATABASE_URL is missing in CI');
  return url;
}
