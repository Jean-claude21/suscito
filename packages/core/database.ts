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

const waiting = new WeakMap<Scoped, (() => void)[]>();

/**
 * Runs `then` once the transaction is committed, never if it fails: waking a machine or performing
 * an action must not happen for something that was not written.
 */
export function afterCommit(tx: Scoped, then: () => void): void {
  waiting.get(tx)?.push(then);
}

async function transaction<T>(
  db: Database,
  settings: Record<string, string>,
  work: (client: Scoped) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  const then: (() => void)[] = [];
  waiting.set(client, then);
  let broken: Error | undefined;
  let result: T;
  try {
    await client.query('begin');
    // Local to the transaction: the pooled connection forgets them at commit or rollback.
    await client.query(
      'select set_config(k, v, true) from unnest($1::text[], $2::text[]) s(k, v)',
      [Object.keys(settings), Object.values(settings)],
    );
    result = await work(client);
    await client.query('commit');
  } catch (error) {
    // A connection that cannot roll back is closed, never given to the next request.
    await client.query('rollback').catch((e: Error) => (broken = e));
    throw error;
  } finally {
    waiting.delete(client);
    client.release(broken);
  }
  for (const run of then) run();
  return result;
}

/**
 * Runs `work` inside one space: row level security shows and accepts only its rows. The application
 * checks who may enter the space before calling this; modules know nothing of accounts. With a
 * `viewer`, what is kept for some people only is hidden from the others; without, the application sees
 * all of the space. `reach`: how far this viewer goes, as the modules read it.
 */
export const inSpace = <T>(
  db: Database,
  space: string,
  work: (client: Scoped) => Promise<T>,
  { viewer = '', reach }: { viewer?: string; reach?: string | null | undefined } = {},
) =>
  transaction(
    db,
    {
      'kete.space': space,
      'kete.scope': 'space',
      'kete.viewer': viewer,
      'kete.reach': reach ?? '',
    },
    work,
  );

/** Runs `work` as the application itself (start-up, clock): every space is in reach. */
export const inSystem = <T>(db: Database, work: (client: Scoped) => Promise<T>) =>
  transaction(
    db,
    { 'kete.space': '', 'kete.scope': 'system', 'kete.viewer': '', 'kete.reach': '' },
    work,
  );

/** Row level security means nothing for a role that bypasses it: production refuses to start. */
export async function bypassesRowLevelSecurity(db: Database): Promise<boolean> {
  const { rows } = await db.query<{ bypass: boolean }>(
    'select (rolsuper or rolbypassrls) as bypass from pg_roles where rolname = current_user',
  );
  return rows[0]?.bypass ?? true;
}
