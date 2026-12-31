// What was chosen for an address, held by the server whatever the agent asks for.
import type { Base } from '@kete/base';
import type { Scoped } from '@kete/core';
import type { Bounds, Case } from '@kete/work';
import { addressOf } from './address.ts';
import { boxesIn } from './boxes.ts';
import { isKnown } from './known.ts';
import { Settings } from './settings.ts';

/** The last message of a matter that came by an address of the company. */
export async function cameBy(tx: Scoped, matter: string) {
  const { rows } = await tx.query<{ box: string; from: string; machine: string | null }>(
    `select values ->> 'box' as box, values ->> 'from' as from, values ->> 'machine' as machine
     from facts where case_id = $1 and name = 'message' and values ? 'box'
     order by version desc limit 1`,
    [matter],
  );
  if (!rows[0]) return null;
  // No longer joined: what is prudent holds.
  const box = (await boxesIn(tx)).find((b) => b.address === rows[0]!.box);
  return { ...rows[0], settings: box?.settings ?? Settings.parse({}) };
}

export const mailBounds =
  (base: Base) =>
  async (tx: Scoped, held: Case): Promise<Bounds | null> => {
    if (held.kind === 'talk') return null;
    const came = await cameBy(tx, held.id);
    if (!came) return null;
    const { rules } = came.settings;
    return {
      ...(rules.sort === 'ask' ? { access: { level: 'propose' } } : {}),
      async right(name, input) {
        if (name !== 'send_message') return { right: 'alone' };
        if (rules.draft === 'never') return { right: 'never' };
        if (!input) return { right: 'alone' };
        const to = addressOf(String(input.to ?? ''));
        const rule = rules[(await isKnown(tx, base, to)) ? 'known' : 'fresh'];
        if (rule === 'never') return { right: 'ask', just: 'draft' };
        // Alone, it only answers whoever wrote, in words, and never a machine.
        const plain =
          to === addressOf(came.from) &&
          to !== came.box &&
          !came.machine &&
          ![input.files ?? []].flat().length;
        return { right: rule === 'alone' && plain ? 'alone' : 'ask' };
      },
    };
  };
