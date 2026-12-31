// The mail, as people read it: what waits for them, what goes on, what is done, what was set aside.
import type { Access, Base } from '@kete/base';
import type { Scoped } from '@kete/core';
import type { Aside } from '@kete/work';
import { addressOf } from './address.ts';
import { recordsAt } from './known.ts';

export const GROUPS = ['read', 'busy', 'done', 'aside'] as const;
export type Group = (typeof GROUPS)[number];
export interface Letter {
  id: string;
  title: string;
  group: Group;
  at: Date;
  /** Who wrote, or to whom the company did. */
  with: string;
  aside: Aside | null;
}
const PAGE = 40;

/**
 * Where a letter stands. What nobody took waits for a person, and so does an order given to an agent,
 * until someone read it.
 */
const STANDS = `case
  when aside is not null and not aside ? 'back' then
    case when aside ->> 'why' = 'order' and not aside ? 'seen' then 'read' else 'aside' end
  when state = 'closed' then 'done'
  when asks > 0 then 'read'
  when working > 0 then 'busy'
  when taken = 0 and wrote is null then 'read'
  else 'done' end`;
const LETTERS = `select id, title, at, aside, coalesce(came, wrote) as "with", ${STANDS} as "group"
  from (select c.id, c.title, c.state, c.aside, c.moved_at as at,
    (select f.values ->> 'from' from facts f where f.case_id = c.id and f.name = 'message'
     order by f.version desc limit 1) as came,
    (select a.input ->> 'to' from actions a where a.case_id = c.id and a.name = 'send_message'
     order by a.at desc limit 1) as wrote,
    (select count(*) from requests q where q.case_id = c.id and q.state = 'open') as asks,
    (select count(*) from runs r where r.case_id = c.id
       and r.state in ('ready', 'running', 'waiting') and r.learns is null) as working,
    (select count(*) from runs r where r.case_id = c.id and r.state <> 'dropped' and r.learns is null) as taken
   from cases c where c.kind = 'case') m where coalesce(came, wrote) is not null`;

export async function letters(
  tx: Scoped,
  { group, before }: { group: Group; before?: string | undefined },
): Promise<Letter[]> {
  const { rows } = await tx.query<Letter>(
    `select * from (${LETTERS}) l where "group" = $1 and ($2::timestamptz is null or at < $2)
     order by at desc, id limit ${PAGE}`,
    [group, before ?? null],
  );
  return rows;
}
/** How many wait for someone. */
export async function toRead(tx: Scoped): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    `select count(*)::int as n from (${LETTERS}) l where "group" = 'read'`,
  );
  return rows[0]!.n;
}
/** One letter, with the records of whoever it is with, among those the reader may see. */
export async function letter(tx: Scoped, base: Base, access: Access, id: string) {
  const { rows } = await tx.query<Letter>(`select * from (${LETTERS}) l where id = $1`, [id]);
  if (!rows[0]) return null;
  const address = addressOf(rows[0].with);
  const records = [];
  for (const { model, record } of address ? await recordsAt(tx, base, address) : []) {
    const seen = await base.get(tx, access, record).catch(() => null);
    if (seen) records.push({ model, id: record, title: seen.title });
  }
  return { ...rows[0], address, records };
}
