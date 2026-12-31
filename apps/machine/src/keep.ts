// Keeps the program of a machine in the version of its server.
import { exec, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

/** How it ends when starting it again would change nothing: removed, or badly set. */
export const FINAL = 77;

export interface Keeping {
  /** The version the server is in. */
  version(): Promise<string>;
  /** Puts that version of the program there. */
  install(version: string): Promise<void>;
  /** Runs it until it ends, and gives how. */
  run(): Promise<number | null>;
  pause(ms: number): Promise<void>;
  signal: AbortSignal;
  log(message: string): void;
}

/** Installs, runs, and does it again when the program ends to leave room for a newer one. */
export async function keepUp(it: Keeping): Promise<'stopped' | 'final'> {
  for (let missed = 0; !it.signal.aborted; missed++) {
    if (missed) await it.pause(Math.min(5000 * 2 ** (missed - 1), 300_000));
    if (it.signal.aborted) break;
    try {
      await it.install(await it.version());
    } catch (error) {
      // The server restarts, or the line is cut: it will come back.
      it.log(`new version: ${(error as Error).message}`);
      continue;
    }
    const how = await it.run();
    if (how === FINAL) return 'final';
    if (how === 0) missed = -1;
  }
  return 'stopped';
}

/**
 * Where `npx` put this program: a new version takes its place there, so that there is only ever one.
 * Nothing when it was started another way.
 */
export const installedIn = (at: string) => {
  const modules = dirname(at);
  return basename(modules) === 'node_modules' ? dirname(modules) : undefined;
};

export function onThisComputer(
  folder: string,
  { server, token, programs }: { server: string; token: string; programs?: string | undefined },
  signal: AbortSignal,
): Pick<Keeping, 'version' | 'install' | 'run'> {
  const program = join(folder, 'node_modules/suscito');
  return {
    async version() {
      const answer = await fetch(`${server}/health`, { signal: AbortSignal.timeout(10_000) });
      if (!answer.ok) throw new Error(`health ${answer.status}`);
      const { version } = (await answer.json()) as { version: string };
      if (!/^[\w.-]{1,64}$/.test(version)) throw new Error('health: no version');
      return version;
    },
    async install(version) {
      const said = await readFile(join(program, 'package.json'), 'utf8').catch(() => '{}');
      if ((JSON.parse(said) as { commit?: string }).commit === version) return;
      const from = `${server}/machine.tgz?v=${version.slice(0, 12)}`;
      await promisify(exec)(`npm install --silent --no-audit --no-fund "${from}"`, {
        cwd: folder,
        signal,
        windowsHide: true,
      });
    },
    run: () =>
      new Promise((ended) => {
        const child = spawn(process.execPath, [join(program, 'suscito.mjs')], {
          stdio: 'inherit',
          env: {
            ...process.env,
            SUSCITO_URL: server,
            SUSCITO_MACHINE_TOKEN: token,
            SUSCITO_FOLLOW: '1',
            ...(programs && { SUSCITO_AGENTS: programs }),
          },
        });
        const stop = () => child.kill();
        signal.addEventListener('abort', stop, { once: true });
        child.once('error', () => ended(null));
        child.once('exit', (code) => {
          signal.removeEventListener('abort', stop);
          ended(code);
        });
      }),
  };
}
