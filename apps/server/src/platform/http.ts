import type { Access } from '@kete/base';
import type { Limit } from '@kete/work';
import type { Push } from '@kete/push';
import type { Connections } from '@kete/tools';
import { type Database, inSpace, KeteError, type Scoped } from '@kete/core';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Engine } from '../engine.ts';
import type { MailIn } from './mail-in.ts';
import type { Assistants } from '../features/assistants/index.ts';
import type { Account, Accounts } from '../features/accounts/index.ts';
import {
  ACCESS_NAMES,
  type Allowed,
  type Companies,
  type Role,
} from '../features/companies/index.ts';
import type { Places } from '../features/machines/index.ts';
import type { Hub } from './hub.ts';

/** What every feature may need. Put together once, in `server.ts`. */
export interface Services {
  db: Database;
  engine: Engine;
  accounts: Accounts;
  companies: Companies;
  assistants: Assistants;
  /** Where e-mail comes in, when it does. */
  mailIn?: MailIn | undefined;
  places: Places;
  connections: Connections;
  push: Push;
  hub: Hub;
  publicUrl: string;
  version: string;
  log(message: string, error?: unknown): void;
}
export type Env = {
  Variables: {
    account: Account;
    company: string;
    role: Role;
    /** How far they go here, and how the database holds them to it. */
    limit: Limit;
    reach: string | null;
    /** Whose private things are shown: theirs, or nobody's. */
    viewer: string;
  };
};
export type App = Hono<Env>;
export type Asked = Context<Env>;

/** What was sent, or nothing: each address checks what it reads. */
export const json = async (c: Context) =>
  ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

/** Who asks is known here; the day it is where they are, they say. */
export const asked = (c: Asked, { asker, ...query }: Record<string, unknown>) => ({
  ...query,
  asker: { ...(asker as object | undefined), me: c.get('account').id },
});

export const id = (c: Context) => {
  const read = z.uuid().safeParse(c.req.param('id'));
  if (!read.success) throw new KeteError('not_found', 404);
  return read.data;
};

/** Several, separated by commas; undefined when none is asked for. */
export const idsIn = (raw: string | undefined): string[] | undefined => {
  if (!raw) return undefined;
  const read = z.array(z.uuid()).max(100).safeParse(raw.split(','));
  if (!read.success) throw new KeteError('bad_request');
  return read.data;
};

/** Someone inside one company: what they may do, and the only space they reach. */
export const allowed = (c: Asked, what: Allowed) =>
  (ACCESS_NAMES[what] as readonly Role[]).includes(c.get('role'));
export const may =
  (what: Allowed): MiddlewareHandler<Env> =>
  async (c, next) => {
    if (!allowed(c, what)) throw new KeteError('not_allowed', 403);
    await next();
  };
export const access = (c: Asked): Access => c.get('limit').access;
/** A case is a page as any other: some only read it. In a talk, whoever is there speaks. */
export async function mayAct(c: Asked, tx: Scoped, matter?: string): Promise<void> {
  if (c.get('limit').cases === 'write') return;
  if (matter) {
    const { rowCount } = await tx.query(`select 1 from cases where id = $1 and kind = 'talk'`, [
      matter,
    ]);
    if (rowCount) return;
  }
  throw new KeteError('not_allowed', 403);
}
export const me = (c: Asked) => ({ kind: 'person', id: c.get('account').id }) as const;
export const inCompany =
  (db: Database) =>
  <T>(c: Asked, job: (tx: Scoped) => Promise<T>) =>
    inSpace(db, c.get('company'), job, { viewer: c.get('viewer'), reach: c.get('reach') });
