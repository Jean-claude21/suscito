import { type Database, inSpace } from '@kete/core';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';

export const Incoming = z.object({
  /** The sender's own id for it: the same message received twice counts once. */
  id: z.string().min(1).max(150).optional(),
  from: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(500).default(''),
  text: z.string().trim().min(1).max(20_000),
  case: z.uuid().optional(),
});

/** A message from outside finds the case it answers, or opens one. The same one twice counts once. */
export async function receive(
  db: Database,
  { work }: Engine,
  space: string,
  m: z.infer<typeof Incoming>,
): Promise<string> {
  return inSpace(db, space, async (tx) => {
    const once = m.id ? `message:${m.id}` : undefined;
    if (once) {
      await tx.query('select pg_advisory_xact_lock(hashtextextended($1 || $2, 1))', [space, once]);
      const known = await tx.query<{ id: string }>(
        'select case_id as id from facts where once = $1',
        [once],
      );
      if (known.rows[0]) return known.rows[0].id;
    }
    const mark = /\[([0-9a-f]{8})\]/.exec(m.subject)?.[1];
    let found = m.case;
    if (!found && mark) {
      // The mark alone is not proof: the sender must be someone this case already wrote to. An
      // answer can come before the sending itself is noted as done.
      const { rows } = await tx.query<{ id: string }>(
        `select c.id from cases c where c.kind = 'case' and left(c.id::text, 8) = $1 and exists (
           select 1 from actions a where a.case_id = c.id and a.state in ('doing', 'done', 'unsure')
             and position(lower(a.input ->> 'to') in lower($2)) > 0) limit 1`,
        [mark, m.from],
      );
      found = rows[0]?.id;
    }
    const by = { kind: 'system', id: 'message' } as const;
    const target =
      found ?? (await work.openCase(tx, { title: m.subject || m.text.slice(0, 80), by })).id;
    await work.publish(tx, {
      case: target,
      name: 'message',
      values: { from: m.from, subject: m.subject, text: m.text },
      by,
      outside: true,
      ...(once ? { once } : {}),
    });
    return target;
  });
}
