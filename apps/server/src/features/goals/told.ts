// What a team, a project or the whole company wants to reach, in words an agent reads.
import type { Scoped } from '@kete/core';
import type { Goal, Goals } from '@kete/goals';
import { ALL } from './sight.ts';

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
  const tell = (place: string, words: string) =>
    told.set(place, [...(told.get(place) ?? []), words]);
  for (const g of await goals.goals(tx))
    if (!g.paused) tell(g.place.kind === ALL ? ALL : g.place.id, inWords(g));
  for (const { state, place, goalText, definition: d } of await goals.bets.bets(tx))
    if (state === 'running')
      tell(
        place.kind === ALL ? ALL : place.id,
        `being tried for "${goalText}": ${d.act} One believes: ${d.text}`,
      );
  return told;
}
