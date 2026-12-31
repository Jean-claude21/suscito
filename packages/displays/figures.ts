import type { Field, Group, Measure } from '@kete/base';
import { money, number } from '@kete/ui';
import { following, sayDay, type Step } from './days.ts';

/** The colours that tell values apart; one more value, and it joins the others. */
export const COLOURS = 6;
export interface Bar {
  key: string | null;
  label: string;
  /** One per series, in their order. Null: nothing was measured. */
  parts: (number | null)[];
}
export interface Series {
  key: string | null;
  label: string;
  /** Its place among the colours. -1: the others, together. */
  colour: number;
}

/** What is measured, in words: its unit, its currency, its day. */
export function sayFigure(value: string | number | null, { of }: Measure, field?: Field): string {
  if (value === null) return '–';
  if (of === 'count' || !field) return number(Number(value));
  if (field.kind === 'money') return money(String(value), field.currency);
  if (field.kind === 'date')
    return sayDay(String(value), { day: 'numeric', month: 'long', year: 'numeric' });
  return `${number(Number(value))}${field.kind === 'number' && field.unit ? ` ${field.unit}` : ''}`;
}
/** Shorter, on an axis. */
export function sayTick(value: number, { of }: Measure, field?: Field): string {
  const compact = { notation: 'compact', maximumFractionDigits: 1 } as const;
  const lang = document.documentElement.lang || 'fr';
  return new Intl.NumberFormat(
    lang,
    of !== 'count' && field?.kind === 'money'
      ? { ...compact, style: 'currency', currency: field.currency }
      : value >= 10_000
        ? compact
        : {},
  ).format(value);
}

/** Round marks from nothing, or from below it, to the highest. `whole`: half a record does not exist. */
export function ticks(low: number, high: number, whole = false): number[] {
  const span = Math.max(high, 0) - Math.min(low, 0) || 1;
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10]
    .map((n) => n * power)
    .find((n) => n >= rough && (!whole || Number.isInteger(n)))!;
  const first = Math.floor(Math.min(low, 0) / step);
  const last = Math.max(Math.ceil(Math.max(high, 0) / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

/** Counting and adding up can be cut in pieces that make a whole; an average cannot. */
export const adds = ({ of }: Measure) => of === 'count' || of === 'sum';

/**
 * Groups as they came from the base, as bars and series. Every period between the first and the last
 * has its place, even empty. `sure`: all the values a series may take, so that a colour never moves.
 */
export function arranged(
  groups: Group[],
  measure: Measure,
  {
    step,
    label,
    sure = [],
  }: { step?: Step | undefined; label(part: number, key: string | null): string; sure?: string[] },
): { bars: Bar[]; series: Series[]; undated: number } {
  const split = (groups[0]?.keys.length ?? 0) > 1;
  const nothing = adds(measure) ? 0 : null;
  const seen = split ? [...new Set(groups.map((g) => g.keys[1] ?? null))] : [null];
  const rank = (key: string | null) => {
    const at = key === null ? -1 : sure.indexOf(key);
    return at < 0 ? Infinity : at;
  };
  if (sure.length) seen.sort((a, b) => rank(a) - rank(b));
  const colour = (key: string | null, i: number) => {
    const at = sure.length ? rank(key) : i;
    return at < COLOURS ? at : -1;
  };
  const known = seen.map((key, i) => ({ key, colour: split ? colour(key, i) : 0 }));
  const own = known.filter((s) => s.colour >= 0);
  const rest = known.filter((s) => s.colour < 0);
  // The others are only one when they can be added up.
  const folds = rest.length > 1 && adds(measure);
  const series: Series[] = [
    ...own.map((s) => ({ ...s, label: split ? label(1, s.key) : '' })),
    ...(folds
      ? [{ key: null, colour: -1, label: '' }]
      : rest.map((s) => ({ ...s, label: label(1, s.key) }))),
  ];
  const cells = new Map<string | null, Map<string | null, number>>();
  let undated = 0;
  for (const g of groups) {
    const [key = null, part = null] = g.keys;
    if (step && key === null) {
      undated += g.count;
      continue;
    }
    if (g.value === null) continue;
    const bar = cells.get(key) ?? new Map<string | null, number>();
    cells.set(key, bar.set(part, Number(g.value)));
  }
  let keys: (string | null)[] = [...new Set(groups.map((g) => g.keys[0] ?? null))];
  if (step) {
    const days = keys.filter((k) => k !== null).sort();
    keys = [];
    for (let day = days[0]; day && day <= days.at(-1)! && keys.length < 400;) {
      keys.push(day);
      day = following(day, step);
    }
  }
  const bars = keys.map((key) => {
    const cell = cells.get(key);
    const read = (part: string | null) => cell?.get(part) ?? nothing;
    return {
      key,
      label: label(0, key),
      parts: series.map((s, i) =>
        folds && i === series.length - 1
          ? rest.reduce((n, r) => n + (read(r.key) ?? 0), 0)
          : read(s.key),
      ),
    };
  });
  return { bars, series, undated };
}
