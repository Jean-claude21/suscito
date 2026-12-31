import type { Field } from '@kete/base';
import { money, number } from '@kete/ui';
import type { Bit } from '../../shared/sentences.ts';

type Line = Record<string, unknown>;
const said = (value: unknown): string =>
  typeof value === 'number'
    ? number(value)
    : typeof value === 'object' && value && 'currency' in value
      ? money(String((value as unknown as { amount: string }).amount), String(value.currency))
      : String(value);

/** The lines that left and those that came, each in a few words. */
export function linesMoved(field: Field, was: unknown, now: unknown): Bit[] {
  if (field.kind !== 'lines') return [];
  // What is worked out follows from the rest, and an id says nothing.
  const read = field.columns.filter((c) => c.kind !== 'link' && !('calc' in c && c.calc));
  const told = (all: unknown) =>
    (Array.isArray(all) ? (all as Line[]) : []).map((line) =>
      read
        .filter((c) => line[c.key] !== undefined && line[c.key] !== null)
        .map((c) => (c.kind === 'text' ? said(line[c.key]) : `${c.label} ${said(line[c.key])}`))
        .join(' · '),
    );
  const [before, after] = [told(was), told(now)];
  const less = (all: string[], those: string[]) => {
    const left = [...those];
    return all.filter((text) => {
      const at = left.indexOf(text);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
  };
  return [
    ...less(before, after).map((text): Bit => ({ how: 'out', text })),
    ...less(after, before).map((text): Bit => ({ how: 'in', text })),
  ];
}
