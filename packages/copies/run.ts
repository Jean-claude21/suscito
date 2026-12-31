import { type ChildProcess, spawn } from 'node:child_process';

/** What the programs of the database read, so that no password is on a command line. */
function access(url: string): NodeJS.ProcessEnv {
  const { hostname, port, username, password, pathname, searchParams } = new URL(url);
  const mode = searchParams.get('sslmode');
  const binding = searchParams.get('channel_binding');
  const options = searchParams.get('options');
  return {
    PATH: process.env.PATH,
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    PGHOST: hostname,
    PGPORT: port || '5432',
    PGUSER: decodeURIComponent(username),
    PGPASSWORD: decodeURIComponent(password),
    PGDATABASE: decodeURIComponent(pathname.slice(1)),
    PGCONNECT_TIMEOUT: '30',
    ...(mode ? { PGSSLMODE: mode } : {}),
    // The authorities this system trusts, as any other connection does.
    ...(mode === 'verify-full' ? { PGSSLROOTCERT: 'system' } : {}),
    ...(binding ? { PGCHANNELBINDING: binding } : {}),
    ...(options ? { PGOPTIONS: options } : {}),
  };
}

/** Starts a program of the database. `done` fails with what it said, when it fails. */
export function run(program: string, argv: string[], url: string) {
  const child: ChildProcess = spawn(program, argv, {
    env: access(url),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let said = '';
  child.stderr!.on('data', (some: Buffer) => (said = (said + some.toString()).slice(-2000)));
  const done = new Promise<void>((ok, fail) => {
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? ok() : fail(new Error(`${program}: ${said.trim() || code}`)),
    );
  });
  // Its failure is read by whoever waits, once its output is done with.
  done.catch(() => {});
  return { out: child.stdout!, done, stop: () => child.kill() };
}
