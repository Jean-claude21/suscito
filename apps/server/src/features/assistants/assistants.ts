// Who let which program in, for which company, and how far. Tokens are kept as their print only.
import type { Access } from '@kete/base';
import { type Database, inSystem, KeteError } from '@kete/core';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { hash, newToken } from '../accounts/index.ts';
import type { Role } from '../companies/index.ts';

export const Level = z.enum(['read', 'propose', 'write']);
export type Level = z.infer<typeof Level>;
export interface Assistant {
  id: string;
  name: string;
  /** Where it was allowed from; null for a key. */
  host: string | null;
  level: Level;
  used: Date | null;
  created: Date;
}
/** One that calls: whom it stands for, where, and what is left to it. */
export interface Caller {
  id: string;
  name: string;
  account: string;
  company: string;
  zone: string;
  access: Access;
}
export interface Tokens {
  access: string;
  refresh: string;
  seconds: number;
}

const HOUR = 3600;
const CODE = 5 * 60;
const REFRESH = 90 * 86_400;
/** An assistant is told apart from the work of an agent by how its token begins. */
export const PREFIX = 'sa_';
const token = () => PREFIX + newToken();
const refused = () => new KeteError('invalid_grant', 400);

/** Never more than the person, whatever it was allowed. */
const accessOf = (role: Role, level: Level): Access => ({
  level: role === 'reader' ? 'read' : level,
});

export function createAssistants(db: Database) {
  const run = <T>(job: Parameters<typeof inSystem<T>>[1]) => inSystem(db, job);

  async function tokensFor(
    tx: Parameters<Parameters<typeof inSystem>[1]>[0],
    id: string,
    before: string | null,
  ): Promise<Tokens> {
    const [access, refresh] = [token(), newToken()];
    await tx.query(
      `update assistants set code_hash = null, code_until = null, challenge = null, sent_to = null,
         access_hash = $2, access_until = now() + make_interval(secs => $3),
         refresh_hash = $4, refresh_before = $5, refresh_until = now() + make_interval(secs => $6)
       where id = $1`,
      [id, hash(access), HOUR, hash(refresh), before, REFRESH],
    );
    return { access, refresh, seconds: HOUR };
  }

  return {
    of: (company: string, account: string): Promise<Assistant[]> =>
      run(
        async (tx) =>
          (
            await tx.query<Assistant>(
              `select id, name, host, level, used_at as used, created_at as created from assistants
               where company_id = $1 and account_id = $2 and access_hash is not null
               order by created_at, id`,
              [company, account],
            )
          ).rows,
      ),
    /** A key for a program that cannot ask by itself. Shown once. */
    key: (company: string, account: string, name: string, level: Level): Promise<string> =>
      run(async (tx) => {
        const made = token();
        await tx.query(
          `insert into assistants (company_id, account_id, name, level, access_hash)
           values ($1, $2, $3, $4, $5)`,
          [company, account, name, level, hash(made)],
        );
        return made;
      }),
    /** The person said yes: a code, good once and for a few minutes. */
    allow: (
      company: string,
      account: string,
      asked: { name: string; host: string; level: Level; challenge: string; to: string },
    ): Promise<string> =>
      run(async (tx) => {
        // Those that never came back for their code are of no use.
        await tx.query(
          'delete from assistants where account_id = $1 and access_hash is null and code_until < now()',
          [account],
        );
        const code = newToken();
        await tx.query(
          `insert into assistants
             (company_id, account_id, name, host, level, code_hash, code_until, challenge, sent_to)
           values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7), $8, $9)`,
          [
            company,
            account,
            asked.name,
            asked.host,
            asked.level,
            hash(code),
            CODE,
            asked.challenge,
            asked.to,
          ],
        );
        return code;
      }),
    exchange: async (code: string, verifier: string, to: string): Promise<Tokens> => {
      const made = await run(async (tx) => {
        const { rows } = await tx.query<{
          id: string;
          challenge: string;
          to: string;
          old: boolean;
        }>(
          `select id, challenge, sent_to as to, code_until < now() as old from assistants
           where code_hash = $1 for update`,
          [hash(code)],
        );
        const held = rows[0];
        if (!held) return null;
        const proof = createHash('sha256').update(verifier).digest('base64url');
        if (held.old || held.to !== to || held.challenge !== proof) {
          // Tried with the wrong proof: it is lost for everyone.
          await tx.query('delete from assistants where id = $1', [held.id]);
          return null;
        }
        return tokensFor(tx, held.id, null);
      });
      if (!made) throw refused();
      return made;
    },
    refresh: (given: string): Promise<Tokens> =>
      run(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `select id from assistants where (refresh_hash = $1 or refresh_before = $1)
             and refresh_until > now() for update`,
          [hash(given)],
        );
        if (!rows[0]) throw refused();
        return tokensFor(tx, rows[0].id, hash(given));
      }),
    byToken: (given: string): Promise<Caller> =>
      run(async (tx) => {
        const { rows } = await tx.query<
          Omit<Caller, 'access'> & { role: Role; level: Level; idle: boolean }
        >(
          `select s.id, s.name, s.account_id as account, s.company_id as company, s.level, m.role,
             a.zone, coalesce(s.used_at < now() - interval '5 minutes', true) as idle
           from assistants s
           join members m on m.company_id = s.company_id and m.account_id = s.account_id
           join accounts a on a.id = s.account_id
           where s.access_hash = $1 and (s.access_until is null or s.access_until > now())`,
          [hash(given)],
        );
        if (!rows[0]) throw new KeteError('unauthenticated', 401);
        const { role, level, idle, ...who } = rows[0];
        // When it last came, to the few minutes: one write a call would be one too many.
        if (idle) await tx.query('update assistants set used_at = now() where id = $1', [who.id]);
        return { ...who, access: accessOf(role, level) };
      }),
    remove: (company: string, account: string, id: string): Promise<void> =>
      run(async (tx) => {
        const { rowCount } = await tx.query(
          'delete from assistants where id = $1 and company_id = $2 and account_id = $3',
          [id, company, account],
        );
        if (!rowCount) throw new KeteError('assistant_unknown', 404);
      }),
  };
}
export type Assistants = ReturnType<typeof createAssistants>;
