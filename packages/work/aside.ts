// A matter that is not for the company: it is set aside with its reason, and someone may take it up.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Aside, type Fact, FACT, json, type Kit } from './model.ts';

export function createAside({
  lockCase,
  setCase,
  moved,
  publish,
  presentPlan,
}: Kit & Holders & Matters) {
  const write = (tx: Scoped, id: string, aside: Aside) =>
    tx.query('update cases set aside = $2 where id = $1', [id, json(aside)]);
  /** What still stands aside, or an error: twice the same button, or two people at once. */
  async function standing(tx: Scoped, id: string): Promise<Aside> {
    const { aside } = await lockCase(tx, id);
    if (!aside || aside.back) throw new KeteError('not_aside', 409);
    return aside;
  }
  /** Whoever worked on it stops. Once someone took it up, it is not set aside again. */
  async function setAside(
    tx: Scoped,
    id: string,
    { why, text = '', by }: { why: string; text?: string; by: Actor },
  ): Promise<void> {
    const held = await lockCase(tx, id);
    if (held.aside) throw new KeteError('already_aside', 409);
    await write(tx, id, { why, text: text.trim().slice(0, 500), by, at: new Date().toISOString() });
    await setCase(tx, id, { state: 'closed' });
  }
  /** Treated all the same: what came from outside is told again, to those who answer for it now. */
  async function takeUp(tx: Scoped, id: string, by: Actor): Promise<void> {
    const aside = await standing(tx, id);
    await write(tx, id, { ...aside, back: { by, at: new Date().toISOString() } });
    await tx.query(`update cases set state = 'open', plan = $2 where id = $1`, [
      id,
      json(await presentPlan(tx)),
    ]);
    const { rows } = await tx.query<Fact>(
      `select ${FACT} from facts where case_id = $1 and outside and run_id is null
       order by at desc, version desc limit 1`,
      [id],
    );
    const came = rows[0];
    if (came)
      await publish(tx, { case: id, name: came.name, values: came.values, by, outside: true });
    else await moved(tx, id);
  }
  /** Read by someone, and left where it is. */
  async function seeAside(tx: Scoped, id: string, by: Actor): Promise<void> {
    const aside = await standing(tx, id);
    await write(tx, id, { ...aside, seen: { by, at: new Date().toISOString() } });
    await moved(tx, id);
  }
  return { setAside, takeUp, seeAside };
}
