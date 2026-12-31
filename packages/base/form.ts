// What a form shows and works out. Nothing here needs a server: the total one sees while writing is
// the one that will be kept.
import { grouped, type Line as Row, worked } from '@kete/sums';
import type { Field, StoredField } from './fields.ts';
import type { Freeze } from './freeze.ts';
import type { Line, Value, Values } from './values.ts';

type Asked = NonNullable<Field['show']>[number];

function holds(c: Asked, values: Values): boolean {
  const v = values[c.field];
  if (c.is === 'empty') return v === undefined || v === false;
  if (c.is === 'filled') return v !== undefined && v !== false;
  const has = (x: unknown) => (Array.isArray(v) ? v.some((one) => one === x) : (v ?? false) === x);
  if (c.is === 'any') return Array.isArray(c.value) && c.value.some(has);
  return c.is === 'equal' ? has(c.value) : !has(c.value);
}

const asked = (field: Pick<Field, 'show'>, values: Values): boolean =>
  (field.show ?? []).every((c) => holds(c, values));

const takesNow = (field: Partial<Field>) =>
  'start' in field && !!field.start && 'now' in field.start;
/** Whether it waits to be shown to take the day it is, or whoever shows it. */
export const comesWhenShown = (field: Partial<Field>) => !!field.show?.length && takesNow(field);
/** Whether it is given by itself: a number, the day, whoever did it. */
const given = (field: Partial<Field>) => field.kind === 'serial' || takesNow(field);

/**
 * Whether what is answered elsewhere makes this field worth asking. What was given by itself at that
 * moment stays seen: a cancelled document keeps its number and its day.
 */
export const isShown = (field: Pick<Field, 'show'> & Partial<Field>, values: Values): boolean =>
  asked(field, values) || (!!field.key && given(field) && values[field.key] !== undefined);

/** Whether a record is at a step where it no longer changes. */
export const isFrozen = (freeze: Freeze | null | undefined, values: Values): boolean =>
  !!freeze && freeze.at.includes(values[freeze.field] as string);

/** What the columns of these lines take a share of. */
export const sharesIn = (f: Field): string[] =>
  f.kind === 'lines'
    ? f.columns.flatMap((c) => ('calc' in c && c.calc && 'share' in c.calc ? [c.calc.share] : []))
    : [];

/** What a calculated field reads. */
export const readsOf = (f: Field): string[] => {
  const calc = 'calc' in f ? f.calc : undefined;
  if (!calc) return [];
  const own = ('instead' in f && f.instead) || [];
  if ('gather' in calc) return [own].flat();
  if ('group' in calc) return [calc.group, ...calc.take.flatMap((t) => t.whole ?? [])];
  return ['sum' in calc ? calc.sum : calc.of.filter((p) => typeof p === 'string'), own].flat(2);
};

function result(field: Field & { kind: 'number' | 'money' }, fields: Field[], values: Values) {
  const calc = field.calc!;
  const said = field.instead && values[field.instead];
  if (said !== undefined) return said;
  // Added up from elsewhere: brought here, never worked out here.
  if ('gather' in calc) return values[field.key];
  const own = field.kind === 'money' ? field.currency : undefined;
  if ('sum' in calc) {
    const from = fields.find((f) => f.key === calc.sum);
    const column = from?.kind === 'lines' ? from.columns.find((c) => c.key === calc.of) : undefined;
    const lines = values[calc.sum] as Line[] | undefined;
    if (!column || !lines) return undefined;
    const currency = column.kind === 'money' ? column.currency : own;
    return worked([{ key: 'x', kind: field.kind, currency, total: true }], cut(lines, column.key))
      .totals['x'];
  }
  const parts = calc.of.map((p) => (typeof p === 'number' ? p : values[p]));
  const currencies = new Set(
    parts.flatMap((p) => (typeof p === 'object' && 'currency' in p ? [p.currency] : [])),
  );
  // Two currencies give nothing: neither a wrong amount nor a guess.
  if (currencies.size > 1 || !calc.of.length) return undefined;
  if (calc.do !== 'multiply') {
    // Nothing was paid yet: what is left to pay is the whole.
    const first = calc.do === 'add' ? parts.find((p) => p !== undefined) : parts[0];
    if (first === undefined) return undefined;
    for (const i of parts.keys()) parts[i] ??= 0;
  }
  const line = Object.fromEntries(parts.map((p, i) => [`p${i}`, p]));
  const of = parts.map((_, i) => `p${i}`);
  const currency = [...currencies][0] ?? own;
  return worked([{ key: 'x', kind: field.kind, currency, calc: { do: calc.do, of } }], [line])
    .lines[0]!['x'];
}
/** A number that is worked out stays within what its field allows: what is missing is never less than none. */
function held(field: Field & { kind: 'number' | 'money' }, value: unknown) {
  if (field.kind !== 'number' || typeof value !== 'number' || 'gather' in field.calc!) return value;
  return Math.min(Math.max(value, field.min ?? value), field.max ?? Infinity);
}
const cut = (lines: Line[], key: string): Row[] => lines.map((l) => ({ x: l[key] }));

/**
 * The values, with what is worked out from them. `only`: these alone moved, and what does not read
 * them stays as it is, even if its formula is another one since.
 */
export function derived(given: StoredField[], values: Values, only?: ReadonlySet<string>): Values {
  const fields = given.filter((f) => !f.archived);
  const next: Values = { ...values };
  const moved = new Set(only);
  const done = new Set<string>();
  const settle = (f: Field) => {
    if (done.has(f.key)) return;
    done.add(f.key);
    if (f.kind === 'lines' && f.calc) {
      const { group, by, take } = f.calc;
      const reads = readsOf(f);
      for (const other of fields) if (reads.includes(other.key)) settle(other);
      // Someone who may not see what it reads sees it as it is.
      if (!group || (only && !reads.some((key) => moved.has(key)))) return;
      const made = grouped(f.columns, by, take, (next[group] ?? []) as Row[], next);
      if (made.length) next[f.key] = made as Line[];
      else delete next[f.key];
      moved.add(f.key);
      return;
    }
    if (f.kind === 'lines') {
      const from = sharesIn(f);
      for (const other of fields) if (from.includes(other.key)) settle(other);
      if (!next[f.key] || (only && ![f.key, ...from].some((key) => moved.has(key)))) return;
      const { lines } = worked(f.columns, next[f.key] as Line[], next);
      next[f.key] = lines as Line[];
      moved.add(f.key);
      return;
    }
    if ((f.kind !== 'number' && f.kind !== 'money') || !f.calc) return;
    const reads = readsOf(f);
    for (const other of fields) if (reads.includes(other.key)) settle(other);
    if (only && !reads.some((key) => moved.has(key))) return;
    const value = held(f, result(f, fields, next));
    if (value === undefined) delete next[f.key];
    else next[f.key] = value as Value;
    moved.add(f.key);
  };
  fields.forEach(settle);
  return next;
}

/** Where the number that tells its records apart is, for a model that numbers them. */
export const serialOf = (fields: readonly { kind: string; key: string; archived?: unknown }[]) =>
  fields.find((f) => f.kind === 'serial' && !f.archived)?.key;
