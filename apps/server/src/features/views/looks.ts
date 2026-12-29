import type { Scoped } from '@kete/core';
import { z } from 'zod';

const Key = z.string().max(40);
/** How someone reads a list: over the view, never in it. */
export const Look = z.object({
  order: z.object({ by: Key, down: z.boolean() }).optional(),
  fields: z.array(Key).min(1).max(40).optional(),
});
export type Look = z.infer<typeof Look>;
export const Looked = z.object({
  place: z.string().regex(/^(page|view|model):[0-9a-f-]{36}$/),
  /** Null: as it is for everyone. */
  look: Look.nullable(),
});
/** Beyond, the oldest go: nobody arranges so many lists. */
const MOST = 500;

export async function looksOf(tx: Scoped, who: string): Promise<Record<string, Look>> {
  const { rows } = await tx.query<{ place: string; look: Look }>(
    'select place, look from looks where account_id = $1',
    [who],
  );
  return Object.fromEntries(rows.map((r) => [r.place, r.look]));
}

export async function setLook(tx: Scoped, who: string, { place, look }: z.infer<typeof Looked>) {
  if (!look || (!look.order && !look.fields)) {
    await tx.query('delete from looks where account_id = $1 and place = $2', [who, place]);
    return;
  }
  await tx.query(
    `insert into looks (space_id, account_id, place, look) values (kete_space(), $1, $2, $3)
     on conflict (space_id, account_id, place) do update set look = excluded.look, kept_at = now()`,
    [who, place, JSON.stringify(look)],
  );
  await tx.query(
    `delete from looks where account_id = $1 and place in
       (select place from looks where account_id = $1 order by kept_at desc offset $2)`,
    [who, MOST],
  );
}
