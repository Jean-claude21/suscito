// Finding again what was said. Row level security leaves only what whoever looks may read.
import type { Scoped } from '@kete/core';
import type { Message } from './model.ts';

export type Found = Pick<Message, 'id' | 'case' | 'actor' | 'text' | 'thread' | 'position' | 'at'>;

/** What holds all these words, whatever their case and accents, the newest first. */
export async function find(
  tx: Scoped,
  {
    text,
    talk,
    before,
    limit = 30,
  }: {
    text: string;
    /** Only in this one. */
    talk?: string | undefined;
    before?: number | undefined;
    limit?: number | undefined;
  },
): Promise<Found[]> {
  const words = text.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const { rows } = await tx.query<Found>(
    `select m.id, m.case_id as "case", m.actor, m.text, m.thread, m.position::float8 as position, m.at
     from messages m join cases c on c.id = m.case_id
     where c.kind = 'talk' and ($2::uuid is null or m.case_id = $2)
       and ($3::float8 is null or m.position < $3)
       and not exists (select 1 from unnest($1::text[]) w
         where strpos(kete_fold(m.text), kete_fold(w)) = 0)
     order by m.position desc limit $4`,
    [words, talk ?? null, before ?? null, Math.min(Math.max(limit, 1), 100)],
  );
  return rows;
}
