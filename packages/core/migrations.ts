import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Database } from './database.ts';

/** A directory of numbered .sql files owned by one package or feature, e.g. base. */
export interface MigrationSource {
  scope: string;
  dir: string;
}

const LOCK = 'kete_migrations';

/**
 * Applies each pending file once, in order (sources in the order given, files by name), each in
 * its own transaction. A file already applied but since edited stops everything: migrations are
 * only ever added. Concurrent runs wait on an advisory lock.
 */
export async function runMigrations(db: Database, sources: MigrationSource[]): Promise<string[]> {
  const client = await db.connect();
  const applied: string[] = [];
  try {
    await client.query('select pg_advisory_lock(hashtext($1))', [LOCK]);
    await client.query(`create table if not exists kete_migrations (
      id text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )`);
    // Locked by default: with no policy, only its owner (the migration runner) reads it.
    await client.query('alter table kete_migrations enable row level security');
    const done = new Map(
      (
        await client.query<{ id: string; checksum: string }>(
          'select id, checksum from kete_migrations',
        )
      ).rows.map((row) => [row.id, row.checksum]),
    );

    for (const source of sources) {
      const files = readdirSync(source.dir)
        .filter((name) => name.endsWith('.sql'))
        .sort();
      for (const file of files) {
        const id = `${source.scope}/${file}`;
        // Line endings do not count: a checkout on Windows may turn LF into CRLF.
        const sql = readFileSync(join(source.dir, file), 'utf8').replace(/\r\n/g, '\n');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const previous = done.get(id);
        if (previous !== undefined) {
          if (previous !== checksum)
            throw new Error(`migration ${id} was edited after it was applied`);
          continue;
        }
        await client.query('begin');
        try {
          await client.query(sql);
          await client.query('insert into kete_migrations (id, checksum) values ($1, $2)', [
            id,
            checksum,
          ]);
          await client.query('commit');
        } catch (error) {
          await client.query('rollback');
          throw error;
        }
        applied.push(id);
      }
    }
    return applied;
  } finally {
    await client.query('select pg_advisory_unlock(hashtext($1))', [LOCK]).catch(() => {});
    client.release();
  }
}

/** The core's own migrations. */
export const CORE_MIGRATIONS: MigrationSource = {
  scope: 'core',
  dir: join(import.meta.dirname, 'migrations'),
};
