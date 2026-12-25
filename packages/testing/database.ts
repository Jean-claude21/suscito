import { randomBytes } from 'node:crypto';
import pg from 'pg';

export interface TestDatabase {
  /** Connection string of a fresh, empty database, as a role that obeys row level security. */
  url: string;
  /**
   * The same database as its owner, which bypasses row level security: only for what runs that way in
   * production, the migrations of a base that already holds data.
   */
  ownerUrl: string;
  /**
   * A role that obeys row level security (not a superuser, no BYPASSRLS), with rights on the
   * public schema. Tests switch to it with `set local role` to prove the policies hold.
   */
  restrictedRole: string;
  drop(): Promise<void>;
}

/** Creates a throwaway database (and role) on the server of `adminUrl`; `drop` removes both. */
export async function createTestDatabase(adminUrl: string): Promise<TestDatabase> {
  const suffix = randomBytes(5).toString('hex');
  const name = `kete_test_${suffix}`;
  const role = `kete_rls_${suffix}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.query(`create role ${role} nologin nosuperuser nobypassrls`);
  await admin.end();

  const adminInside = new URL(adminUrl);
  adminInside.pathname = `/${name}`;
  const inside = new pg.Client({ connectionString: adminInside.toString() });
  await inside.connect();
  await inside.query(`grant usage, create on schema public to ${role}`);
  await inside.query(
    `alter default privileges in schema public grant select, insert, update, delete on tables to ${role}`,
  );
  await inside.query(
    `alter default privileges in schema public grant usage on sequences to ${role}`,
  );
  await inside.query(`grant ${role} to current_user`);
  await inside.end();

  // Every connection obeys the policies, as in production: a superuser would see every row, and a
  // read the policies empty would pass the tests.
  const url = new URL(adminInside);
  url.searchParams.set('options', `-c role=${role}`);

  return {
    url: url.toString(),
    ownerUrl: adminInside.toString(),
    restrictedRole: role,
    async drop() {
      const cleanup = new pg.Client({ connectionString: adminUrl });
      await cleanup.connect();
      await cleanup.query(`drop database if exists ${name} with (force)`);
      await cleanup.query(`drop role if exists ${role}`);
      await cleanup.end();
    },
  };
}
