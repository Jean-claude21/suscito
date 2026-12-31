// A company that ends, and a person who goes: nothing of theirs stays behind.
import { type Database, inSpace, inSystem, KeteError, type Scoped } from '@kete/core';
import type { Engine } from '../../engine.ts';
import { forgetRights } from '../rights/index.ts';

/** Every table that holds what is a company's, as the database knows them: a new one is never missed. */
async function tablesOf(tx: Scoped): Promise<string[]> {
  const { rows } = await tx.query<{ name: string }>(
    `select quote_ident(c.relname) as name from pg_class c
     join pg_attribute a on a.attrelid = c.oid and a.attname = 'space_id' and not a.attisdropped
     where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace order by 1`,
  );
  return rows.map((r) => r.name);
}

/** The company and all it holds, at once or not at all. Its name is written again by whoever asks. */
export async function eraseCompany(
  db: Database,
  { files }: Engine,
  company: string,
  name: unknown,
): Promise<{ name: string; people: { id: string; email: string; locale: string }[] }> {
  return inSystem(db, async (tx) => {
    const { rows } = await tx.query<{ name: string }>(
      'select name from companies where id = $1 for update',
      [company],
    );
    const own = rows[0]?.name;
    if (!own) throw new KeteError('company_unknown', 404);
    if (typeof name !== 'string' || name.trim() !== own) throw new KeteError('name_differs');
    const { rows: people } = await tx.query<{ id: string; email: string; locale: string }>(
      `select a.id, a.email, a.locale from members m join accounts a on a.id = m.account_id
       where m.company_id = $1`,
      [company],
    );
    await files.forget(tx, company);
    // In one gesture: they lean on one another both ways, and are looked at only once all are gone.
    const all = (await tablesOf(tx)).map(
      (table, i) => `t${i} as (delete from ${table} where space_id = $1)`,
    );
    await tx.query(`with ${all.join(', ')} delete from companies where id = $1`, [company]);
    return { name: own, people };
  });
}

/** Someone goes from a company: what they held is given back, what was theirs alone goes too. */
export async function leaveCompany(
  db: Database,
  { work, absences }: Engine,
  company: string,
  person: string,
) {
  // As the company, not as whoever removes them: a briefing is seen by its person only.
  await inSpace(db, company, async (tx) => {
    await absences.without(tx, person, true);
    await work.leave(tx, person);
    await forgetRights(tx, person);
    await work.removeBriefings(tx, { person });
  });
}

export interface Holds {
  company: string;
  name: string;
  /** They alone manage it, or agents there still think on their machine. */
  why: 'last_admin' | 'agents';
  /** Nobody else is in it: it can end with them. */
  alone: boolean;
}

/** What keeps someone from deleting their account, company by company. */
export async function holdsOf(db: Database, person: string): Promise<Holds[]> {
  const { rows } = await inSystem(db, (tx) =>
    tx.query<Holds>(
      `select * from (select c.id as company, c.name,
         case when m.role = 'admin' and not exists (select 1 from members o where o.company_id = c.id
             and o.role = 'admin' and o.account_id <> $1) then 'last_admin'
           when exists (select 1 from agents a where a.space_id = c.id and a.owner = $1::text)
             then 'agents' end as why,
         not exists (select 1 from members o where o.company_id = c.id and o.account_id <> $1) as alone
       from members m join companies c on c.id = m.company_id where m.account_id = $1
       order by m.joined_at) h where why is not null`,
      [person],
    ),
  );
  return rows;
}

/** What someone kept for themselves alone, wherever they were. */
const THEIRS = [
  'delete from connections where owner = $1 and not shared',
  'delete from views where owner = $1 and private',
  'delete from boards where owner = $1 and private',
  'delete from push_devices where person = $1',
  'delete from invitations where lower(email) = (select lower(email) from accounts where id = $1::uuid)',
  'delete from accounts where id = $1::uuid',
];

export async function eraseAccount(db: Database, person: string): Promise<void> {
  await inSystem(db, async (tx) => {
    for (const one of THEIRS) await tx.query(one, [person]);
  });
}
