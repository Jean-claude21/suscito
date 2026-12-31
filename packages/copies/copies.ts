import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { run } from './run.ts';
import { sealing } from './seal.ts';

const HOUR = 3_600_000;
/** A night, and the time to make it. */
const LATE = 26 * HOUR;
const TRIES = 3;
const NAME = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)Z\.copy$/;

export interface CopiesOptions {
  /** The database, as a role that sees every row. */
  url: string;
  /** Outside of the database. */
  dir: string;
  /** The key that seals. */
  seals: string;
  /** The hour of the night, in universal time. */
  hour?: number;
  days?: number;
  now?: () => Date;
  log(message: string, error?: unknown): void;
}

export interface Copies {
  /** Makes one now, and gives its file. */
  make(): Promise<string>;
  /** `ok` as long as a whole copy is recent. Reads the folder only: the database may sleep. */
  state(): Promise<{ ok: boolean; last: Date | null }>;
  start(): Promise<void>;
  stop(): void;
}

const dateOf = (name: string) => {
  const at = NAME.exec(name);
  return at && new Date(`${at[1]}T${at[2]}:${at[3]}:${at[4]}Z`);
};

export function createCopies(options: CopiesOptions): Copies {
  const { url, dir, seals, hour = 2, days = 14, now = () => new Date(), log } = options;
  let timer: NodeJS.Timeout | undefined;
  let making: Promise<string> | undefined;
  let stop = () => {};

  const names = async () => (await readdir(dir).catch(() => [])).filter((n) => NAME.test(n)).sort();

  async function write() {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const at = now();
    const name = `${at.toISOString().slice(0, 19).replaceAll(':', '-')}Z.copy`;
    const path = join(dir, name);
    const part = `${path}.${process.pid}.part`;
    const dump = run('pg_dump', ['--format=custom'], url);
    stop = dump.stop;
    try {
      await pipeline(dump.out, sealing(seals), createWriteStream(part, { mode: 0o600 }));
      // Its output may end well before it says that it failed.
      await dump.done;
      await rename(part, path);
    } catch (error) {
      dump.stop();
      await rm(part, { force: true });
      throw error;
    }
    // Only once a newer one is whole: a server that fails to copy keeps what it has.
    for (const old of await names())
      if (at.getTime() - dateOf(old)!.getTime() > days * 24 * HOUR) await rm(join(dir, old));
    return path;
  }
  const make = () => (making ??= write().finally(() => (making = undefined)));

  async function state() {
    const last = dateOf((await names()).at(-1) ?? '');
    return { ok: !!last && now().getTime() - last.getTime() < LATE, last };
  }

  const after = (wait: number, then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, wait).unref();
  };
  function tonight() {
    const at = now();
    const next = new Date(at);
    next.setUTCHours(hour, 0, 0, 0);
    if (next <= at) next.setUTCDate(next.getUTCDate() + 1);
    after(next.getTime() - at.getTime(), () => void night());
  }
  async function night(left = TRIES - 1): Promise<void> {
    try {
      await make();
      log('copy made');
    } catch (error) {
      log('copy failed', error);
      if (left) return after(HOUR, () => void night(left - 1));
    }
    tonight();
  }

  return {
    make,
    state,
    async start() {
      if ((await state()).ok) tonight();
      // Soon after a start the database is awake anyway.
      else after(60_000, () => void night());
    },
    stop() {
      clearTimeout(timer);
      stop();
    },
  };
}
