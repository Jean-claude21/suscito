import { KeteError, type Scoped } from '@kete/core';
import { type Limit, read } from '@kete/work';
import { z } from 'zod';
import type { Role } from '../companies/index.ts';
import { CASES, Level, limitOf, OTHERS, Page, type Rule, type Someone, Subject } from './levels.ts';

const Change = z.object({
  who: Subject,
  page: Page,
  /** Null: no rule of its own any more. */
  level: Level.nullable(),
});

/** Every rule, and what counts for these people and agents, in one question to the database. */
export async function knownOf(
  tx: Scoped,
  ids: string[],
): Promise<{ rules: Rule[]; who: Map<string, Someone> }> {
  const { rows } = await tx.query<{
    rules: Rule[];
    roles: Record<string, Role>;
    teams: { id: string; has: string[] }[];
  }>(
    `select
       (select coalesce(jsonb_agg(jsonb_build_object('kind', who_kind, 'id', who_id, 'page', page,
          'level', level)), '[]') from rights) as rules,
       (select coalesce(jsonb_object_agg(account_id, role), '{}') from members
          where company_id = kete_space() and account_id::text = any($1)) as roles,
       (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'has',
          jsonb_path_query_array(definition, '$.members[*].id')) order by created_at, id), '[]')
          from teams where jsonb_path_query_array(definition, '$.members[*].id') ?| $1) as teams`,
    [ids],
  );
  const { rules, roles, teams } = rows[0]!;
  const who = ids.map((id): [string, Someone] => [
    id,
    { id, role: roles[id], teams: teams.flatMap((t) => (t.has.includes(id) ? [t.id] : [])) },
  ]);
  return { rules, who: new Map(who) };
}

export async function limitsOf(tx: Scoped, ids: string[]): Promise<Map<string, Limit>> {
  if (!ids.length) return new Map();
  const { rules, who } = await knownOf(tx, [...new Set(ids)]);
  return new Map([...who].map(([id, one]) => [id, limitOf(rules, one)]));
}

/** Someone at the door of a company: null when they are not of it. */
export async function memberIn(
  tx: Scoped,
  account: string,
): Promise<{ role: Role; limit: Limit } | null> {
  const { rules, who } = await knownOf(tx, [account]);
  const one = who.get(account)!;
  return one.role ? { role: one.role, limit: limitOf(rules, one) } : null;
}

export async function setRight(tx: Scoped, raw: unknown): Promise<void> {
  const { who, page, level } = read(Change, raw);
  if (who.kind === 'team' && page === OTHERS) throw new KeteError('bad_request');
  if (page === CASES && level === 'mine') throw new KeteError('bad_request');
  if (page !== CASES && page !== OTHERS) {
    const known = await tx.query('select 1 from models where id = $1 and deleted_at is null', [
      page,
    ]);
    if (!known.rowCount) throw new KeteError('model_unknown', 404);
  }
  const found = await tx.query(
    {
      everyone: `select 1 where $1 = ''`,
      team: 'select 1 from teams where id::text = $1',
      one: `select 1 from members where company_id = kete_space() and account_id::text = $1
        union all select 1 from agents where deleted_at is null and id::text = $1`,
    }[who.kind],
    [who.id],
  );
  if (!found.rowCount) throw new KeteError('nobody', 404);
  await tx.query(
    level
      ? `insert into rights (space_id, who_kind, who_id, page, level)
         values (kete_space(), $1, $2, $3, $4)
         on conflict (space_id, who_kind, who_id, page) do update set level = excluded.level`
      : `delete from rights where who_kind = $1 and who_id = $2 and page = $3 and $4::text is null`,
    [who.kind, who.id, page, level],
  );
}

/** Someone, a team or an agent is gone: so is what was said of them. */
export const forgetRights = (tx: Scoped, who: string) =>
  tx.query('delete from rights where who_id = $1', [who]);
