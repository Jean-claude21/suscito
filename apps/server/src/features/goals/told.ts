// What a team or a project wants to reach, in words an agent reads.
import type { Scoped } from '@kete/core';
import type { Goal, Goals } from '@kete/goals';

const figure = (n: number, unit: string) => `${n}${unit ? ` ${unit}` : ''}`;
const inWords = ({ definition: d, known, hands }: Goal) => {
  const now = d.count ? known?.value : hands.goal?.value;
  const { lever, guard } = d;
  return [
    `${d.text}: ${now === undefined ? 'no figure yet' : `${figure(now, d.unit)} now`}, ${d.side === 'least' ? 'at least' : 'at most'} ${figure(d.target, d.unit)} by ${d.by}`,
    d.kind === 'bold' ? 'an ambition' : 'a commitment',
    lever && `what one can do for it: ${lever.text}`,
    guard && `what must not be harmed: ${guard.text}`,
  ]
    .filter(Boolean)
    .join('; ');
};

/** By place, those followed now. The last known figures: nothing is counted again here. */
export async function aimsOf(goals: Goals, tx: Scoped): Promise<Map<string, string[]>> {
  const told = new Map<string, string[]>();
  for (const g of await goals.goals(tx))
    if (!g.paused) told.set(g.place.id, [...(told.get(g.place.id) ?? []), inWords(g)]);
  return told;
}
