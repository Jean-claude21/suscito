import { randomUUID } from 'node:crypto';
import { type Database, inSpace, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { checkAddress } from './net.ts';
import { type Remote, type RemoteTool, type Secret, SignIn, UnauthorizedError } from './remote.ts';
import type { Seal } from './seal.ts';

const Right = z.enum(['alone', 'ask', 'never']);
export type ToolRight = z.infer<typeof Right>;
/** How far one agent goes in a service, whatever the tool. */
const Mode = z.object({ reads: z.enum(['alone', 'ask']), writes: Right });
export type ToolMode = z.infer<typeof Mode>;
export type ToolHolder = { kind: 'agent' | 'team'; id: string };
export interface Connection {
  id: string;
  owner: string;
  name: string;
  url: string;
  state: 'waiting' | 'ready' | 'lost';
  shared: boolean;
  /** The agents that may use it. Null: all of them. */
  agents: string[] | null;
  /** The teams whose agents have it too. */
  teams: string[];
  tools: RemoteTool[];
  /** What was chosen for one tool: a limit for every agent. */
  rights: Record<string, ToolRight>;
  /** What was chosen for one agent. */
  modes: Record<string, ToolMode>;
  at: Date;
}
export interface ToolUse {
  id: string;
  agent: string;
  tool: string;
  about: string | null;
  outcome: 'done' | 'refused' | 'failed';
  at: Date;
}
export interface ConnectionsOptions {
  db: Database;
  seal: Seal;
  remote: Remote;
  /** For tests: services on this machine. */
  anywhere?: boolean;
}

const Added = z.object({
  url: z.url().max(2000),
  name: z.string().trim().max(80).optional(),
  key: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .regex(/^[\x20-\x7e]+$/)
    .optional(),
  /** Where the key goes. Nothing said: `Authorization: Bearer`. */
  header: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9-]{0,60}$/)
    .optional(),
});
const Changed = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  shared: z.boolean().optional(),
  agents: z.array(z.uuid()).max(200).nullable().optional(),
  rights: z.record(z.string().max(200), Right).optional(),
});
const read = <T>(shape: z.ZodType<T>, raw: unknown): T => {
  const found = shape.safeParse(raw);
  if (!found.success) throw new KeteError('bad_request');
  return found.data;
};

const CONNECTION = 'id, owner, name, url, state, shared, agents, teams, tools, rights, modes, at';
const USES = 200;

const CLOSER: ToolRight[] = ['alone', 'ask', 'never'];
/**
 * Reading is free, writing is asked for, unless its owner chose otherwise. For an agent, what was chosen
 * for it may close a tool further, never open what was limited tool by tool.
 */
export function rightOn(
  of: Pick<Connection, 'rights' | 'modes'>,
  tool: Pick<RemoteTool, 'name' | 'reads'>,
  agent?: string,
): ToolRight {
  const limit = of.rights[tool.name];
  const mode = agent === undefined ? undefined : of.modes[agent];
  const own = mode && (tool.reads ? mode.reads : mode.writes);
  if (limit && own) return CLOSER[Math.max(CLOSER.indexOf(limit), CLOSER.indexOf(own))]!;
  return limit ?? own ?? (tool.reads ? 'alone' : 'ask');
}

/** The space and the connection a person comes back for, as `state` says it. `finish` checks it. */
export function backFor(params: URLSearchParams): { space: string; id: string } | null {
  const [space, id] = (params.get('state') ?? '').split('.');
  return z.uuid().safeParse(space).success && z.uuid().safeParse(id).success
    ? { space: space!, id: id! }
    : null;
}

/** What went wrong, as a code a person is told. */
const problemOf = (error: unknown): KeteError => {
  if (error instanceof KeteError) return error;
  if (error instanceof SignIn || error instanceof UnauthorizedError)
    return new KeteError('sign_in_failed', 422);
  if ((error as { status?: unknown }).status === 403) return new KeteError('key_refused', 422);
  return new KeteError('service_unreachable', 422);
};

export function createConnections({ db, seal, remote, anywhere = false }: ConnectionsOptions) {
  /** One at a time by connection: two that renew the same key would lose it. */
  const turns = new Map<string, Promise<unknown>>();
  function inTurn<T>(id: string, job: () => Promise<T>): Promise<T> {
    const mine = (turns.get(id) ?? Promise.resolve()).then(job, job);
    const last = mine
      .catch(() => {})
      .finally(() => {
        if (turns.get(id) === last) turns.delete(id);
      });
    turns.set(id, last);
    return mine;
  }

  async function get(tx: Scoped, id: string): Promise<Connection> {
    const { rows } = await tx.query<Connection>(
      `select ${CONNECTION} from connections where id = $1 and space_id = kete_space()`,
      [id],
    );
    if (!rows[0]) throw new KeteError('connection_unknown', 404);
    return rows[0];
  }
  async function own(tx: Scoped, id: string, owner: string): Promise<Connection> {
    const found = await get(tx, id);
    if (found.owner !== owner) throw new KeteError('not_yours', 403);
    return found;
  }
  /** Those who look see theirs and what is shared. One whose owner is still signing in is not there. */
  async function list(tx: Scoped): Promise<Connection[]> {
    const { rows } = await tx.query<Connection>(
      `select ${CONNECTION} from connections where space_id = kete_space() and state <> 'waiting'
       order by at, id`,
    );
    return rows;
  }
  /**
   * What an agent may use now. `only`: the one person it speaks with, if there is nobody else; what
   * someone kept for themselves is there for them alone.
   */
  const usable = async (
    tx: Scoped,
    { id, teams }: { id: string; teams: string[] },
    only: string | null,
  ): Promise<Connection[]> =>
    (await list(tx)).filter(
      (c) =>
        c.state === 'ready' &&
        (c.shared || c.owner === only) &&
        (c.agents === null || c.agents.includes(id) || c.teams.some((t) => teams.includes(t))),
    );

  const secretOf = async (tx: Scoped, id: string): Promise<Secret> => {
    const { rows } = await tx.query<{ secret: string }>(
      'select secret from connections where id = $1 and space_id = kete_space()',
      [id],
    );
    if (!rows[0]) throw new KeteError('connection_unknown', 404);
    return JSON.parse(seal.open(rows[0].secret, id)) as Secret;
  };
  const keep = (tx: Scoped, id: string, secret: Secret, state: Connection['state']) =>
    tx.query('update connections set secret = $2, state = $3 where id = $1', [
      id,
      seal.close(JSON.stringify(secret), id),
      state,
    ]);
  const learn = (tx: Scoped, id: string, tools: RemoteTool[]) =>
    tx.query('update connections set tools = $2 where id = $1', [id, JSON.stringify(tools)]);

  /** Connects a service. `go`: where its owner signs in first; then see `finish`. */
  async function connect(
    space: string,
    owner: string,
    raw: unknown,
  ): Promise<{ connection: string; go?: string }> {
    const { url, name, key, header } = read(Added, raw);
    const to = new URL(url);
    if (!anywhere) checkAddress(to);
    const id = randomUUID();
    const secret: Secret = key
      ? {
          key: header
            ? { header, value: key }
            : { header: 'authorization', value: /^bearer /i.test(key) ? key : `Bearer ${key}` },
        }
      : { mark: `${space}.${id}` };
    let tools: RemoteTool[] = [];
    let go: string | undefined;
    try {
      tools = await remote.tools(url, secret);
    } catch (error) {
      if (!(error instanceof SignIn)) throw problemOf(error);
      go = error.at;
    }
    await inSpace(db, space, async (tx) => {
      // What was begun and left there an hour ago is not taken up again.
      await tx.query(
        `delete from connections where space_id = kete_space() and state = 'waiting'
           and at < now() - interval '1 hour'`,
      );
      await tx.query(
        `insert into connections (id, space_id, owner, name, url, state, tools, secret)
         values ($1, kete_space(), $2, $3, $4, $5, $6, $7)`,
        [
          id,
          owner,
          name || to.hostname,
          url,
          go ? 'waiting' : 'ready',
          JSON.stringify(tools),
          seal.close(JSON.stringify(secret), id),
        ],
      );
    });
    return { connection: id, ...(go ? { go } : {}) };
  }

  /** The person is back from the service, with what it gave them. */
  const finish = (space: string, owner: string, id: string, params: URLSearchParams) =>
    inTurn(id, async (): Promise<Connection> => {
      const [held, secret] = await inSpace(db, space, async (tx) => [
        await own(tx, id, owner),
        await secretOf(tx, id),
      ]);
      const asked = secret.state;
      try {
        await remote.signedIn(held.url, secret, params);
        const tools = await remote.tools(held.url, secret);
        return await inSpace(db, space, async (tx) => {
          await keep(tx, id, secret, 'ready');
          await learn(tx, id, tools);
          return get(tx, id);
        });
      } catch (error) {
        // Never opened: nothing stays of it.
        if (held.state === 'waiting' && params.get('state') === asked)
          await inSpace(db, space, (tx) =>
            tx.query(`delete from connections where id = $1 and state = 'waiting'`, [id]),
          );
        throw problemOf(error);
      }
    });

  /** Reads its tools again; or, when it was lost, has its owner sign in again. */
  const renew = (space: string, owner: string, id: string) =>
    inTurn(id, async (): Promise<{ go?: string }> => {
      const [held, secret] = await inSpace(db, space, async (tx) => [
        await own(tx, id, owner),
        await secretOf(tx, id),
      ]);
      try {
        const tools = await remote.tools(held.url, secret);
        await inSpace(db, space, async (tx) => {
          await keep(tx, id, secret, 'ready');
          await learn(tx, id, tools);
        });
        return {};
      } catch (error) {
        if (!(error instanceof SignIn)) throw problemOf(error);
        await inSpace(db, space, (tx) => keep(tx, id, secret, 'lost'));
        return { go: error.at };
      }
    });

  async function change(tx: Scoped, id: string, owner: string, raw: unknown): Promise<Connection> {
    const held = await own(tx, id, owner);
    const next = read(Changed, raw);
    const rights = Object.fromEntries(
      Object.entries({ ...held.rights, ...next.rights }).filter(([name]) =>
        held.tools.some((t) => t.name === name),
      ),
    );
    const { rows } = await tx.query<Connection>(
      `update connections set name = $2, shared = $3, agents = $4, rights = $5 where id = $1
       returning ${CONNECTION}`,
      [
        id,
        next.name ?? held.name,
        next.shared ?? held.shared,
        next.agents === undefined ? held.agents : next.agents,
        JSON.stringify(rights),
      ],
    );
    return rows[0]!;
  }

  /** Gives it to an agent or a team, or takes it back. What every agent has is not taken from one. */
  async function give(
    tx: Scoped,
    id: string,
    owner: string,
    to: ToolHolder,
    given: boolean,
  ): Promise<Connection> {
    const held = await own(tx, id, owner);
    if (to.kind === 'agent' && held.agents === null) {
      if (!given) throw new KeteError('for_every_agent', 409);
      return held;
    }
    const column = to.kind === 'agent' ? 'agents' : 'teams';
    const { rows } = await tx.query<Connection>(
      `update connections set ${column} = array_remove(${column}, $2::uuid)
         ${given ? '|| array[$2::uuid]' : ''} where id = $1 returning ${CONNECTION}`,
      [id, to.id],
    );
    return rows[0]!;
  }
  /** Chooses how far an agent goes there. Null: as usual. */
  async function settle(
    tx: Scoped,
    id: string,
    owner: string,
    agent: string,
    raw: unknown,
  ): Promise<Connection> {
    await own(tx, id, owner);
    const mode = read(Mode.nullable(), raw);
    const { rows } = await tx.query<Connection>(
      `update connections set modes = (modes - $2::text)
         || case when $3::jsonb is null then '{}'::jsonb else jsonb_build_object($2::text, $3::jsonb) end
       where id = $1 returning ${CONNECTION}`,
      [id, agent, mode && JSON.stringify(mode)],
    );
    return rows[0]!;
  }

  /** `anyone`: who manages the place may end what is shared there. */
  async function remove(tx: Scoped, id: string, owner: string, anyone = false): Promise<void> {
    const held = await get(tx, id);
    if (held.owner !== owner && !(anyone && held.shared)) throw new KeteError('not_yours', 403);
    await tx.query('delete from connections where id = $1', [id]);
  }

  async function uses(tx: Scoped, id: string): Promise<ToolUse[]> {
    await get(tx, id);
    const { rows } = await tx.query<ToolUse>(
      `select id, agent, tool, about, outcome, at from tool_uses where connection_id = $1
       order by at desc limit 20`,
      [id],
    );
    return rows;
  }

  /** Uses a tool. Outside any transaction: the service takes its time. */
  const call = (
    space: string,
    id: string,
    tool: string,
    input: Record<string, unknown>,
    by: { agent: string; about: string },
  ) =>
    inTurn(id, async () => {
      const [held, secret] = await inSpace(db, space, async (tx) => [
        await get(tx, id),
        await secretOf(tx, id),
      ]);
      const before = JSON.stringify(secret);
      const ended = (outcome: ToolUse['outcome'], state: Connection['state'] = 'ready') =>
        inSpace(db, space, async (tx) => {
          if (state === 'lost')
            await tx.query(`update connections set state = 'lost' where id = $1`, [id]);
          else if (JSON.stringify(secret) !== before) await keep(tx, id, secret, state);
          await tx.query(
            `insert into tool_uses (space_id, connection_id, agent, tool, about, outcome)
             select kete_space(), id, $2, $3, $4, $5 from connections where id = $1`,
            [id, by.agent, tool, by.about, outcome],
          );
          await tx.query(
            `delete from tool_uses where connection_id = $1 and id not in
               (select id from tool_uses where connection_id = $1 order by at desc limit ${USES})`,
            [id],
          );
        });
      if (held.state !== 'ready') throw new KeteError('connection_lost', 409);
      try {
        const answer = await remote.call(held.url, secret, tool, input);
        await ended(answer.refused ? 'refused' : 'done');
        return answer;
      } catch (error) {
        const lost =
          error instanceof SignIn ||
          error instanceof UnauthorizedError ||
          (error instanceof KeteError && ['key_refused', 'key_needed'].includes(error.code));
        await ended('failed', lost ? 'lost' : 'ready');
        // Turned away at the door: nothing was done there. Otherwise, nobody knows.
        throw lost ? new KeteError('connection_lost', 409) : new KeteError('service_silent', 502);
      }
    });

  return { get, list, usable, connect, finish, renew, change, give, settle, remove, uses, call };
}
export type Connections = ReturnType<typeof createConnections>;
