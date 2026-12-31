// Whether the company already deals with an address.
import type { Base } from '@kete/base';
import type { Scoped } from '@kete/core';

/**
 * It wrote there before, or a person kept this address. What an agent noted, or what came from outside,
 * proves nothing: a stranger would be known by writing twice.
 */
export async function isKnown(tx: Scoped, base: Base, address: string): Promise<boolean> {
  const wrote = await tx.query(
    `select 1 from actions where name = 'send_message' and state = 'done' and way is null
       and lower(input ->> 'to') = $1
     union all select 1 from sent_papers where state = 'done' and lower(recipient) = $1 limit 1`,
    [address],
  );
  if (wrote.rowCount) return true;
  for (const { record, sure } of await recordsAt(tx, base, address))
    if (record && sure) return true;
  return false;
}

/** The records that hold this address, and whether a person put it there. */
export async function recordsAt(tx: Scoped, base: Base, address: string) {
  const found: { model: string; record: string; title: string; sure: boolean }[] = [];
  for (const model of await base.models(tx, { level: 'manage' }))
    for (const f of model.fields) {
      if (f.archived || f.kind !== 'text' || f.format !== 'email') continue;
      const { rows } = await tx.query<(typeof found)[number]>(
        `select model_id as model, id as record, title,
           sources #>> array[$2::text, 'how'] in ('said', 'confirmed') as sure
         from records where model_id = $1 and deleted_at is null and lower(values ->> $2) = $3
         order by created_at limit 5`,
        [model.id, f.key, address],
      );
      found.push(...rows);
    }
  return found;
}
