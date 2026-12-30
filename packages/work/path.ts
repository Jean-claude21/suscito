// How steps follow one another. Nothing here needs a server: the drawing reads the same as the engine.
import type { Condition } from '@kete/base';
import type { Attribution } from './domain.ts';

/** What a step that nobody holds gives: the record it made or changed. */
export const MADE = 'record';

/** The model of the record a step starts from. Undefined when there is none, or several. */
export function modelBefore(
  { wake }: Pick<Attribution, 'wake'>,
  held: { definition: Attribution }[],
  passed: string[] = [],
): string | undefined {
  const from = new Set<string | undefined>();
  if (wake.start) from.add(wake.start.on === 'record' ? wake.start.model : undefined);
  for (const name of wake.facts) {
    if (passed.includes(name)) continue;
    const before = held.find((a) => a.definition.result.fact === name)?.definition;
    const link = before?.does && before.result.fields.find((f) => f.key === MADE);
    if (link) from.add(link.kind === 'link' && !link.multiple ? link.model : undefined);
    // Someone did it about a record: it is still about this one.
    else from.add(before && modelBefore(before, held, [...passed, name]));
  }
  // All of them are there: one that leads to a record is enough.
  if (wake.mode === 'all') from.delete(undefined);
  return from.size === 1 ? [...from][0] : undefined;
}

/** Whether the two can never hold of one record. In doubt, they can. */
function apart(a: Condition, b: Condition): boolean {
  if (a.field !== b.field || a.than || b.than) return false;
  const among = (c: Condition) =>
    c.is === 'equal' || c.is === 'any' ? [c.value ?? []].flat() : null;
  const [these, those] = [among(a), among(b)];
  if (these && those) return !these.some((v) => those.includes(v as never));
  if (typeof a.value !== 'number' || typeof b.value !== 'number') return false;
  const low = (c: Condition) =>
    ['over', 'from', 'equal'].includes(c.is) ? Number(c.value) : -Infinity;
  const high = (c: Condition) =>
    ['under', 'until', 'equal'].includes(c.is) ? Number(c.value) : Infinity;
  const [from, to] = [Math.max(low(a), low(b)), Math.min(high(a), high(b))];
  const open = [a, b].some(
    (c) => (c.is === 'over' || c.is === 'under') && (c.value === from || c.value === to),
  );
  return from > to || (from === to && open);
}

/** Whether what one step writes in the base is what another waits for. */
export function writesFor(
  { does, result, wake: own }: Attribution,
  { wake }: Attribution,
): boolean {
  const { start } = wake;
  const link = does && result.fields.find((f) => f.key === MADE);
  if (start?.on !== 'record' || link?.kind !== 'link' || link.model !== start.model) return false;
  if (start.change === 'created') return does!.kind === 'make';
  if (start.field && !does!.values[start.field]) return false;
  // What was true of the record when it began still is, but for what it writes.
  const held =
    does!.kind === 'change' && !does!.by && own.start?.on === 'record' ? own.start.where : [];
  return start.where.every((c) => {
    const from = does!.values[c.field];
    if (!from) return !held.some((h) => apart(h, c));
    // Written in advance: it is known whether it is the value the other waits for.
    if (!('value' in from) || !['equal', 'any'].includes(c.is)) return true;
    const given = [from.value].flat() as unknown[];
    return [c.value ?? []].flat().some((v) => given.includes(v));
  });
}

/** Whether it writes itself something the other looks at: only then can it make it true again. */
export function movesFor(one: Attribution, other: Attribution): boolean {
  const { start } = other.wake;
  if (!writesFor(one, other) || start?.on !== 'record') return false;
  const looked = [start.field, ...start.where.flatMap((c) => [c.field, c.than])].filter(Boolean);
  return !looked.length || one.does!.kind === 'make' || looked.some((f) => f! in one.does!.values);
}
