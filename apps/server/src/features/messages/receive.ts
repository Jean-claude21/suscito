import { type Database, inSpace, KeteError } from '@kete/core';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import { addressOf } from './address.ts';
import { withoutQuoted } from './mail.ts';

export const Incoming = z.object({
  /** The sender's own id for it: the same message received twice counts once. */
  id: z.string().min(1).max(150).optional(),
  from: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(500).default(''),
  text: z.string().trim().min(1).max(20_000),
  case: z.uuid().optional(),
  /** What it carried and that was not kept, by name. */
  left: z.array(z.string().max(200)).max(20).optional(),
});

export type Machine = 'ad' | 'automatic';
/** What is known of one that came by e-mail. */
export interface Way {
  /** The address of the company it was written to. */
  box: string;
  machine?: Machine | undefined;
  /** Nobody reads it: it is set aside as it comes. */
  aside?: boolean;
}

/** A message from outside finds the case it answers, or opens one. The same one twice counts once. */
export async function receive(
  { db, engine: { work, files } }: { db: Database; engine: Engine },
  space: string,
  m: z.infer<typeof Incoming>,
  carried: { name: string; bytes: Uint8Array }[] = [],
  way?: Way,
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
    const from = addressOf(m.from);
    if (!found && mark && from && !way?.aside) {
      // The mark alone is not proof: the sender must be someone this case already wrote to. An
      // answer can come before the sending itself is noted as done.
      const { rows } = await tx.query<{ id: string }>(
        `select c.id from cases c where c.kind = 'case' and left(c.id::text, 8) = $1 and exists (
           select 1 from actions a where a.case_id = c.id and a.state in ('doing', 'done', 'unsure')
             and lower(a.input ->> 'to') = $2) limit 1`,
        [mark, from],
      );
      found = rows[0]?.id;
    }
    const by = { kind: 'system', id: 'message' } as const;
    const title = m.subject || m.text.slice(0, 80);
    const target =
      found ?? (await work.openCase(tx, { title, by, ...(way?.aside && { quiet: true }) })).id;
    if (way?.aside) await work.setAside(tx, target, { why: way.machine!, by });
    const kept: string[] = [];
    const left = [...(m.left ?? [])];
    for (const f of carried) {
      await tx.query('savepoint file');
      try {
        const { id } = await files.add(tx, { ...f, actor: by });
        kept.push(id);
      } catch (error) {
        // One that cannot be kept never costs the message.
        if (!(error instanceof KeteError)) throw error;
        await tx.query('rollback to savepoint file');
        left.push(f.name.slice(0, 200));
      }
    }
    await files.attach(tx, kept, [{ kind: 'case', id: target }]);
    await work.publish(tx, {
      case: target,
      name: 'message',
      values: {
        from: m.from,
        subject: m.subject,
        // An answer: what it quotes is already here.
        text: found ? withoutQuoted(m.text) : m.text,
        ...(kept.length ? { files: kept } : {}),
        ...(left.length ? { files_left_out: left } : {}),
        ...(way ? { box: way.box } : {}),
        ...(way?.machine ? { machine: way.machine } : {}),
      },
      by,
      outside: true,
      ...(once ? { once } : {}),
    });
    return target;
  });
}
