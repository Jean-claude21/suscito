// Who is in the company, and by which clock they live.
import type { Actor, Scoped } from '@kete/core';

export async function zoneOf(tx: Scoped, person: string): Promise<string> {
  const { rows } = await tx.query<{ zone: string }>(
    'select zone from accounts where id::text = $1',
    [person],
  );
  return rows[0]?.zone ?? 'UTC';
}

/** An agent lives by the clock of whoever it belongs to. */
export async function personOf(tx: Scoped, { kind, id }: Actor): Promise<string> {
  if (kind === 'system') {
    // A step of the company: whoever answers for it.
    const { rows } = await tx.query<{ who: string | null }>(
      `select v.definition #>> '{does,who}' as who from attributions a
       join attribution_versions v on v.attribution_id = a.id and v.version = a.version
       where a.id::text = $1`,
      [id],
    );
    return rows[0]?.who ?? id;
  }
  if (kind !== 'agent') return id;
  const { rows } = await tx.query<{ owner: string }>(
    'select owner from agents where id::text = $1',
    [id],
  );
  return rows[0]?.owner ?? id;
}

export async function people(tx: Scoped) {
  const { rows } = await tx.query<{ id: string; name: string }>(
    `select a.id::text as id, a.name from members m join accounts a on a.id = m.account_id
     where m.company_id = kete_space()`,
  );
  return rows;
}

export async function peopleNames(tx: Scoped, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { rows } = await tx.query<{ id: string; name: string }>(
    'select id::text as id, name from accounts where id::text = any($1)',
    [ids],
  );
  return new Map(rows.map((r) => [r.id, r.name]));
}
