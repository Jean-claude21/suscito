import pg from 'pg';

export type Database = pg.Pool;
/** A connection inside one transaction. */
export type Scoped = pg.PoolClient;

/** One small pool. Idle connections close quickly so a serverless database can sleep. */
export function createDatabase(url: string, onError: (error: Error) => void = () => {}): Database {
  const pool = new pg.Pool({
    connectionString: url,
    max: 8,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', onError);
  return pool;
}

async function transaction<T>(
  db: Database,
  settings: Record<string, string>,
  work: (client: Scoped) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  let broken: Error | undefined;
  try {
    await client.query('begin');
    // Local to the transaction: the pooled connection forgets them at commit or rollback.
    for (const [name, value] of Object.entries(settings))
      await client.query('select set_config($1, $2, true)', [name, value]);
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    // A connection that cannot roll back is closed, never given to the next request.
    await client.query('rollback').catch((e: Error) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
}

/**
 * Runs `work` inside one space: row level security shows and accepts only its rows. The application
 * checks who may enter the space before calling this; modules know nothing of accounts.
 */
export const inSpace = <T>(db: Database, space: string, work: (client: Scoped) => Promise<T>) =>
  transaction(db, { 'kete.space': space, 'kete.scope': 'space' }, work);

/** Runs `work` as the application itself (start-up, clock): every space is in reach. */
export const inSystem = <T>(db: Database, work: (client: Scoped) => Promise<T>) =>
  transaction(db, { 'kete.space': '', 'kete.scope': 'system' }, work);

/** Row level security means nothing for a role that bypasses it: production refuses to start. */
export async function bypassesRowLevelSecurity(db: Database): Promise<boolean> {
  const { rows } = await db.query<{ bypass: boolean }>(
    'select (rolsuper or rolbypassrls) as bypass from pg_roles where rolname = current_user',
  );
  return rows[0]?.bypass ?? true;
}
