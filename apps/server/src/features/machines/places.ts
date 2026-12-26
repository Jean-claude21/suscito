import { type Database, inSystem, KeteError } from '@kete/core';
import { z } from 'zod';
import { hash, newToken } from '../accounts/index.ts';
import type { Hub } from '../../platform/hub.ts';
import type { Sandbox } from './sandbox.ts';

interface Place {
  id: string;
  owner: string;
  name: string;
  kind: 'own' | 'sandbox';
  host: string | null;
  problem: string | null;
  agents: string[];
}
/** What a place looks like to its person. */
export type PlaceState = 'on' | 'asleep' | 'away' | 'preparing' | 'signed_out' | 'failed';
export interface SeenPlace {
  id: string;
  name: string;
  kind: 'own' | 'sandbox';
  agents: string[];
  state: PlaceState;
}
const SignIn = z.object({
  program: z.string().max(40),
  state: z.enum(['code', 'done', 'failed']),
  url: z
    .url({ protocol: /^https$/ })
    .max(500)
    .optional(),
  code: z.string().max(40).optional(),
});
export type SignIn = Omit<z.infer<typeof SignIn>, 'state'> & {
  state: 'asked' | 'code' | 'done' | 'failed';
};

const PLACE = 'id, account_id as owner, name, kind, host_id as host, problem, agents';

export interface PlacesOptions {
  db: Database;
  hub: Hub;
  publicUrl: string;
  sandbox?: Sandbox | undefined;
  /** Who may have a sandbox. */
  sandboxFor?: (email: string) => boolean;
  /** Without work for this long, a sandbox sleeps. */
  quiet?: number;
  /** How long a woken sandbox has to come back by itself, before it is started again. */
  patience?: number;
  log(message: string, error?: unknown): void;
}

/** Where a person's agents think: their machines, and the sandbox this server wakes for them. */
export function createPlaces(options: PlacesOptions) {
  const { db, hub, publicUrl, sandbox, log, quiet = 120_000, patience = 20_000 } = options;
  const may = (email: string) => !!sandbox && !!options.sandboxFor?.(email);
  /** What this server does with a sandbox right now, one thing after the other. In memory. */
  const kept = new Map<
    string,
    { last: Promise<void>; timer?: NodeJS.Timeout; asleep?: boolean; preparing?: boolean }
  >();
  const signing = new Map<string, SignIn>();
  const line = (id: string) => `machine:${id}`;
  const here = (id: string) => hub.present(line(id)) && !kept.get(id)?.asleep;
  const showed = (owner: string) => hub.tell(`person:${owner}`, 'machine');

  const all = (owner: string) =>
    inSystem(db, async (tx) => {
      const { rows } = await tx.query<Place>(
        `select ${PLACE} from machines where account_id = $1 order by created_at`,
        [owner],
      );
      return rows;
    });
  async function one(owner: string, id: string): Promise<Place> {
    const found = (await all(owner)).find((p) => p.id === id);
    if (!found) throw new KeteError('not_found', 404);
    return found;
  }
  const trouble = (id: string, problem: string | null) =>
    inSystem(db, (tx) =>
      tx.query('update machines set problem = $2 where id = $1 and problem is distinct from $2', [
        id,
        problem,
      ]),
    );

  /** One thing at a time with a sandbox: it never wakes while it falls asleep. */
  function then(id: string, what: string, job: () => Promise<void>): Promise<void> {
    const at = kept.get(id) ?? { last: Promise.resolve() };
    kept.set(id, at);
    at.last = at.last.then(job).catch((error: unknown) => log(`sandbox ${what}`, error));
    return at.last;
  }
  const comes = async (id: string, ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; await pause(200))
      if (hub.present(line(id))) return true;
    return false;
  };
  function wake(place: Place) {
    clearTimeout(kept.get(place.id)?.timer);
    return then(place.id, 'wake', async () => {
      if (!place.host || here(place.id)) return;
      try {
        await sandbox!.wake(place.host);
        kept.get(place.id)!.asleep = false;
        if (await comes(place.id, patience)) return;
        // It was stopped rather than asleep: nothing runs there any more.
        await sandbox!.run(place.host, START);
        if (!(await comes(place.id, 120_000))) throw new Error('never came');
      } catch (error) {
        await trouble(place.id, 'failed');
        throw error;
      } finally {
        showed(place.owner);
      }
    });
  }
  /** Makes the sandbox if it is not made, leaves the key and the program there, and waits for it. */
  function prepareIn(place: Place, token: string) {
    const job = then(place.id, 'prepare', async () => {
      try {
        let { host } = place;
        if (!host) {
          host = await sandbox!.create(`suscito-${place.id.slice(0, 8)}`);
          const known = await inSystem(db, (tx) =>
            tx.query('update machines set host_id = $2 where id = $1', [place.id, host]),
          );
          // Taken away while it was being made.
          if (!known.rowCount) return await sandbox!.remove(host);
        }
        await sandbox!.run(host, prepare(publicUrl, token));
        if (!(await comes(place.id, 180_000))) throw new Error('never came');
      } catch (error) {
        await trouble(place.id, 'failed');
        throw error;
      } finally {
        const at = kept.get(place.id);
        if (at) at.preparing = false;
        showed(place.owner);
      }
    });
    kept.get(place.id)!.preparing = true;
    showed(place.owner);
    return job;
  }
  /** From the start again, with a new key: the first one was never kept. */
  async function prepareAgain(place: Place) {
    const token = newToken();
    await inSystem(db, (tx) =>
      tx.query('update machines set token_hash = $2, problem = null where id = $1', [
        place.id,
        hash(token),
      ]),
    );
    if (place.host) await sandbox!.wake(place.host).catch(() => {});
    void prepareIn(place, token);
  }
  function rest(place: Pick<Place, 'id' | 'owner' | 'host'>) {
    return then(place.id, 'sleep', async () => {
      const at = kept.get(place.id)!;
      // Something came since: it stays up.
      if (!at.timer || at.asleep) return;
      delete at.timer;
      await sandbox!.sleep(place.host!);
      at.asleep = true;
      // Its line looks open from here, and nobody is there any more.
      hub.tell(line(place.id), 'leave');
      showed(place.owner);
    })
      .then(() => wanted(place.owner))
      .catch((error: unknown) => log('sandbox call', error));
  }

  /** Work is ready for this person: someone must be there to take it. */
  async function wanted(owner: string): Promise<void> {
    hub.tell(`machines:${owner}`, 'work');
    if (!sandbox) return;
    const { rows } = await inSystem(db, (tx) =>
      tx.query<Place & { free: boolean; tied: boolean }>(
        `select ${PLACE}, free, tied from machines m, lateral (
             select coalesce(bool_or(a.definition #>> '{thinks,place}' is null), false) as free,
               coalesce(bool_or(a.definition #>> '{thinks,place}' = m.id::text), false) as tied
             from runs r join agents a on a.id = r.agent_id
             where r.owner = m.account_id::text and r.state = 'ready'
               and (r.not_before is null or r.not_before <= now())) w
         where m.account_id::text = $1`,
        [owner],
      ),
    );
    const other = rows.some((p) => p.kind === 'own' && !p.problem && here(p.id));
    for (const p of rows)
      if (p.kind === 'sandbox' && p.host && !p.problem && (p.tied || (p.free && !other)))
        if (!here(p.id)) void wake(p);
  }

  return {
    may,
    wanted,
    async seen(owner: string): Promise<SeenPlace[]> {
      return (await all(owner)).map(({ id, name, kind, agents, problem, host }) => ({
        id,
        name,
        kind,
        agents,
        state: kept.get(id)?.preparing
          ? 'preparing'
          : problem === 'failed' || (kind === 'sandbox' && !host)
            ? 'failed'
            : problem === 'signed_out'
              ? 'signed_out'
              : here(id)
                ? 'on'
                : kind === 'sandbox'
                  ? 'asleep'
                  : 'away',
      }));
    },
    /** A machine of theirs. Its key is shown once: only its hash is kept. */
    async add(owner: string, name: unknown): Promise<{ id: string; token: string }> {
      const read = z.string().trim().min(1).max(60).safeParse(name);
      if (!read.success) throw new KeteError('bad_name');
      if ((await all(owner)).length >= 10) throw new KeteError('too_many_machines', 409);
      const token = newToken();
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ id: string }>(
          'insert into machines (account_id, name, token_hash) values ($1, $2, $3) returning id',
          [owner, read.data, hash(token)],
        ),
      );
      return { id: rows[0]!.id, token };
    },
    /** Answers at once; the person sees it become ready. */
    async addSandbox(person: { id: string; email: string }): Promise<{ id: string }> {
      if (!may(person.email)) throw new KeteError('not_allowed', 403);
      const token = newToken();
      const { rows } = await inSystem(db, (tx) =>
        tx.query<Place>(
          `insert into machines (account_id, name, kind, token_hash) values ($1, 'Sandbox', 'sandbox', $2)
           on conflict do nothing returning ${PLACE}`,
          [person.id, hash(token)],
        ),
      );
      const place = rows[0];
      if (!place) throw new KeteError('sandbox_already', 409);
      void prepareIn(place, token);
      return { id: place.id };
    },
    async newKey(owner: string, id: string): Promise<{ token: string }> {
      if ((await one(owner, id)).kind !== 'own') throw new KeteError('not_allowed', 403);
      const token = newToken();
      await inSystem(db, (tx) =>
        tx.query('update machines set token_hash = $2, problem = null where id = $1', [
          id,
          hash(token),
        ]),
      );
      hub.tell(line(id), 'leave');
      return { token };
    },
    /** Tries again what did not come. */
    async retry(owner: string, id: string): Promise<void> {
      const place = await one(owner, id);
      if (place.kind !== 'sandbox' || !sandbox) throw new KeteError('not_allowed', 403);
      // It never came once: it was not finished.
      if (!place.host || !place.agents.length) return prepareAgain(place);
      await trouble(id, null);
      showed(owner);
      void wake(place);
    },
    async remove(owner: string, id: string): Promise<void> {
      const place = await one(owner, id);
      clearTimeout(kept.get(id)?.timer);
      // At its host first: if that fails, the person still sees it and asks again.
      if (place.host) await sandbox?.remove(place.host);
      await inSystem(db, (tx) => tx.query('delete from machines where id = $1', [id]));
      hub.tell(line(id), 'leave');
      signing.delete(id);
      kept.delete(id);
      showed(owner);
    },

    async byToken(token: string): Promise<Place> {
      const { rows } = await inSystem(db, (tx) =>
        tx.query<Place>(`select ${PLACE} from machines where token_hash = $1`, [hash(token)]),
      );
      if (!rows[0]) throw new KeteError('unauthenticated', 401);
      return rows[0];
    },
    /** It is there, with these programs. Signed out when none of them can work. */
    async arrived(place: Place, agents: string[], out: string[]): Promise<void> {
      const problem = agents.length && agents.every((a) => out.includes(a)) ? 'signed_out' : null;
      await inSystem(db, async (tx) => {
        await tx.query(
          `update machines set agents = $2, problem = $3
           where id = $1 and (agents, problem) is distinct from ($2::text[], $3::text)`,
          [place.id, agents, problem],
        );
        // What waited for it to be signed in again waits no more.
        if (place.problem && !problem)
          await tx.query(
            `update runs set not_before = null
             where owner = $1 and state = 'ready' and problem = 'limit'`,
            [place.owner],
          );
      });
    },
    signedOut: (place: Place) => trouble(place.id, 'signed_out'),
    /** Another place of this person can go on at once with what this one leaves. */
    async another(place: Place): Promise<boolean> {
      return (await all(place.owner)).some(
        (p) =>
          p.id !== place.id &&
          !p.problem &&
          (here(p.id) || p.kind === 'sandbox') &&
          !!p.agents.length,
      );
    },
    /** It has work, or it has none and may sleep soon. */
    busy(place: Place, busy: boolean): void {
      if (place.kind !== 'sandbox' || !sandbox) return;
      const at = kept.get(place.id) ?? { last: Promise.resolve() };
      kept.set(place.id, at);
      clearTimeout(at.timer);
      delete at.timer;
      const waits = ['asked', 'code'].includes(signing.get(place.id)?.state ?? '');
      if (!busy && !waits) at.timer = setTimeout(() => void rest(place), quiet).unref();
    },

    /** Asks the program to sign in where it is. The link and the code only pass through here. */
    async signIn(owner: string, id: string, program: unknown): Promise<void> {
      const place = await one(owner, id);
      if (typeof program !== 'string' || !place.agents.includes(program))
        throw new KeteError('bad_request');
      if (place.kind === 'sandbox' && !here(id)) await wake(place);
      if (!here(id)) throw new KeteError('machine_away', 409);
      signing.set(id, { program, state: 'asked' });
      this.busy(place, true);
      hub.tell(line(id), `sign-in:${program}`);
    },
    signInSaid(place: Place, raw: unknown): void {
      const read = SignIn.safeParse(raw);
      if (!read.success || signing.get(place.id)?.program !== read.data.program)
        throw new KeteError('bad_request');
      signing.set(place.id, read.data);
      hub.tell(`person:${place.owner}`, 'sign_in');
    },
    async signingIn(owner: string, id: string): Promise<SignIn | null> {
      await one(owner, id);
      return signing.get(id) ?? null;
    },
    /** What a server that stopped left half made is made again by the next one. */
    async resume(): Promise<void> {
      if (!sandbox) return;
      const { rows } = await inSystem(db, (tx) =>
        tx.query<Place>(
          `select ${PLACE} from machines
           where kind = 'sandbox' and agents = '{}' and problem is null`,
        ),
      );
      for (const place of rows)
        if (!kept.get(place.id)?.preparing && !here(place.id)) await prepareAgain(place);
    },
    /** For the trials: nothing goes on once they are over. */
    async settle(): Promise<void> {
      for (const at of kept.values()) clearTimeout(at.timer);
      await Promise.all([...kept.values()].map((at) => at.last));
    },
  };
}
export type Places = ReturnType<typeof createPlaces>;

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Starts the program there. A lock, and not a look at what runs, says whether it already does. */
const START =
  'cd ~/suscito && (nohup setsid flock -n keep.lock sh keep.sh >>keep.log 2>&1 </dev/null &)';
/** Leaves there the key and a small script that keeps the program up, always in this server's version. */
export function prepare(url: string, token: string): string {
  const keep = `cd ~/suscito
while :; do
  v=$(node -e 'fetch(process.argv[1]).then((r) => r.json()).then((h) => console.log(h.version))' ${url}/health)
  npm install --silent --no-audit --no-fund "${url}/machine.tgz?v=$v" && SUSCITO_URL=${url} SUSCITO_MACHINE_TOKEN=$(cat key) SUSCITO_FOLLOW=1 SUSCITO_AGENTS=codex node_modules/.bin/suscito
  sleep 5
done
`;
  const put = (text: string, file: string) =>
    `echo ${Buffer.from(text).toString('base64')} | base64 -d > ${file}`;
  return `umask 077 && mkdir -p ~/suscito && cd ~/suscito && ${put(token, 'key')} && ${put(keep, 'keep.sh')} && ${START}`;
}
