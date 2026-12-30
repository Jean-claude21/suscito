// How steps follow one another. Nothing here needs a server: the drawing reads the same as the engine.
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

/** Whether what one step writes in the base is what another waits for. */
export function writesFor({ does, result }: Attribution, { wake }: Attribution): boolean {
  const { start } = wake;
  const link = does && result.fields.find((f) => f.key === MADE);
  if (start?.on !== 'record' || link?.kind !== 'link' || link.model !== start.model) return false;
  if (start.change === 'created') return does!.kind === 'make';
  if (!start.field) return true;
  const from = does!.values[start.field];
  if (!from) return false;
  // Written in advance: it is known whether it is the value the other waits for.
  if (!('value' in from)) return true;
  const given = [from.value].flat() as unknown[];
  return start.where.every(
    (c) =>
      c.field !== start.field ||
      !['equal', 'any'].includes(c.is) ||
      [c.value ?? []].flat().some((v) => given.includes(v)),
  );
}
