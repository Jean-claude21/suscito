import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { run } from './run.ts';
import { opening } from './seal.ts';

/** How many rows each table holds, for a role that sees them all. */
export async function countRows(url: string): Promise<Record<string, number>> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin isolation level repeatable read read only');
    // A table held back by row level security is an error here, never a smaller figure.
    await client.query('set local row_security = off');
    const { rows } = await client.query<{ name: string }>(
      `select quote_ident(tablename) as name from pg_tables where schemaname = 'public' order by 1`,
    );
    const counts: Record<string, number> = {};
    for (const { name } of rows) {
      const got = await client.query<{ n: string }>(`select count(*) as n from public.${name}`);
      counts[name] = Number(got.rows[0]!.n);
    }
    return counts;
  } finally {
    await client.end();
  }
}

/** Puts a copy back in an empty database. The opened copy is on this machine only while it is read. */
export async function putBack(options: { file: string; opens: string; url: string }) {
  const { file, opens, url } = options;
  if (Object.keys(await countRows(url)).length) throw new Error('this database is not empty');
  const dir = await mkdtemp(join(tmpdir(), 'kete-copy-'));
  const open = join(dir, 'open');
  try {
    // Opened to its end first: an altered copy never reaches a database.
    await pipeline(
      createReadStream(file),
      opening(opens),
      createWriteStream(open, { mode: 0o600 }),
    );
    const { out, done } = run(
      'pg_restore',
      // Its owner and its rights are those of the database it enters.
      [
        '--no-owner',
        '--no-acl',
        '--single-transaction',
        '--exit-on-error',
        `--dbname=${decodeURIComponent(new URL(url).pathname.slice(1))}`,
        open,
      ],
      url,
    );
    out.resume();
    await done;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return countRows(url);
}
