// Going back on what an agent did over a while: shown first, then done exactly as shown.
import { createHash } from 'node:crypto';
import type { Access, TakenBack } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import { note } from './journal.ts';
import { sentOnes } from './past.ts';

/** More than that is not read by anyone: the period is made shorter. */
const MOST = 200;
export const Back = z.object({
  agent: z.uuid(),
  since: z.coerce.date(),
  until: z.coerce.date().optional(),
  /** Those to leave as they are. */
  off: z.array(z.uuid()).max(MOST).default([]),
  /** From now on it asks before it changes a record. */
  ask: z.boolean().default(false),
  /** What was on the screen. Without it, nothing is done: it is only shown. */
  seen: z.string().max(80).optional(),
});

const signed = (all: TakenBack[]) =>
  createHash('sha256')
    .update(JSON.stringify(all.map(({ change, how, why, back }) => [change.id, how, why, back])))
    .digest('hex');

export async function goBack(
  tx: Scoped,
  { base, work }: Pick<Engine, 'base' | 'work'>,
  access: Access,
  by: Actor,
  { agent: id, since, until, off, ask, seen }: z.infer<typeof Back>,
) {
  const agent = await work.agent(tx, id);
  const { changes, last } = await base.past(tx, access, { who: id, since, until, limit: MOST });
  const done = changes.filter((c) => c.state === 'applied');
  const ids = done.filter((c) => !off.includes(c.id)).map((c) => c.id);
  const items = await base.takeBack(tx, access, by, ids, { dry: seen === undefined });
  const sign = signed(items);
  // Someone wrote in between: all of it is put aside, and shown again.
  if (seen !== undefined && seen !== sign) throw new KeteError('changed_since', 409);
  const { access: may, name } = agent.definition;
  const asks = may.level !== 'write';
  if (seen !== undefined) {
    if (ask && !asks)
      await work.saveAgent(tx, {
        id,
        owner: agent.owner,
        definition: { ...agent.definition, access: { ...may, level: 'propose' } },
      });
    const n = items.filter((i) => i.how !== 'kept').length;
    const detail = { n, ...(ask && !asks && { asks: 'yes' }) };
    await note(tx, by, { what: 'agent', did: 'taken_back', on: id, name, detail });
  }
  return {
    items,
    /** Left as they are, because it was asked. */
    off: done.filter((c) => off.includes(c.id)),
    sent: await sentOnes(tx, undefined, MOST, { agent: id, since, ...(until && { until }) }),
    sign,
    asks,
    /** There is more in this period than what is shown. */
    more: !!last,
  };
}
export type GoneBack = Awaited<ReturnType<typeof goBack>>;
