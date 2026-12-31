// What fields say of one another: refused when it cannot hold, kept when someone cannot see it.
import { KeteError } from '@kete/core';
import { type Access, hiddenKeys } from './access.ts';
import type { Column, Field, Grouping, StoredField } from './fields.ts';
import { TITLE } from './fields.ts';
import { readsOf, sharesIn } from './form.ts';
import { readValue } from './values.ts';

type Lines = Extract<Field, { kind: 'lines' }>;
type Wrong = 'show_wrong' | 'start_wrong' | 'calc_wrong' | 'gather_wrong';

const counts = (f: { kind: string }) => f.kind === 'number' || f.kind === 'money';

function showHolds(field: Field, fields: Field[]): boolean {
  if (field.key === TITLE) return !field.show;
  return (field.show ?? []).every((c) => {
    const other = fields.find((f) => f.key === c.field);
    // One that is itself hidden or not would make a chain nobody can follow.
    if (!other || other === field || other.show) return false;
    if (c.is === 'empty' || c.is === 'filled') return true;
    if (['lines', 'file', 'money', 'serial'].includes(other.kind)) return false;
    const values = c.is === 'any' ? c.value : [c.value];
    if (!Array.isArray(values) || !values.length) return false;
    const one = { ...other, multiple: false } as Field;
    return values.every((v) => v !== undefined && readValue(one, v) !== undefined);
  });
}

function startHolds(field: Field, fields: Field[]): boolean {
  const start = 'start' in field ? field.start : undefined;
  if (!start) return true;
  if ('calc' in field && field.calc) return false;
  if ('now' in start) return field.kind === 'date' || field.kind === 'who';
  if ('value' in start) return readValue(field, start.value) !== undefined;
  const by = fields.find((f) => f.key === start.by);
  return by?.kind === 'link' && !by.multiple && by !== field;
}

function operationHolds(
  to: { kind: string },
  calc: { do: string; of: (string | number)[] },
  find: (key: string) => { kind: string } | undefined,
): boolean {
  const parts = calc.of.map((p) =>
    typeof p === 'number' ? { kind: 'number', fixed: true } : find(p),
  );
  if (!parts.length || !parts.every((p) => p && counts(p))) return false;
  const amounts = parts.filter((p) => p!.kind === 'money').length;
  if (calc.do === 'multiply') return amounts === (to.kind === 'money' ? Math.min(amounts, 1) : 0);
  // An amount is added to amounts, a number to numbers.
  return parts.every((p) => 'fixed' in p! || p!.kind === to.kind);
}

function columnsHold(
  columns: Column[],
  fields: Field[],
  wrong: (what: Wrong, label: string) => never,
) {
  columns.forEach((c, i) => {
    const before = columns.slice(0, i);
    const calc = 'calc' in c ? c.calc : undefined;
    const among = (key: string) => before.find((b) => b.key === key);
    if (
      calc &&
      !('share' in calc
        ? among(calc.by)?.kind === 'number' &&
          fields.some((f) => f.key === calc.share && f.kind === c.kind)
        : operationHolds(c, calc, among))
    )
      wrong('calc_wrong', c.label);
    if (c.start && !columns.some((b) => b.kind === 'link' && b.key === c.start!.by && b !== c))
      wrong('start_wrong', c.label);
  });
}

/** Each column takes one of the same kind; those added up count, and come to a field that does too. */
function groupHolds(field: Lines, calc: Grouping, fields: Field[]): boolean {
  const from = fields.find((f) => f.key === calc.group);
  if (from?.kind !== 'lines' || from.calc || field.start || field.required) return false;
  if (calc.take.length !== field.columns.length) return false;
  if (!calc.take.some((t) => t.as === calc.by && !t.whole)) return false;
  return field.columns.every((c) => {
    const t = calc.take.find((x) => x.as === c.key);
    const read = from.columns.find((x) => x.key === t?.from);
    if (!t || read?.kind !== c.kind || c.start || ('calc' in c && c.calc)) return false;
    if (c.key === calc.by) return c.kind !== 'money';
    const alike = (x: { kind: string; currency?: string | undefined } | undefined) =>
      x?.kind === c.kind && (c.kind !== 'money' || x.currency === c.currency);
    return counts(c) && alike(read) && (!t.whole || alike(fields.find((f) => f.key === t.whole)));
  });
}

function calcHolds(field: Field, fields: Field[]): boolean {
  const calc = 'calc' in field ? field.calc : undefined;
  const instead = 'instead' in field ? field.instead : undefined;
  if (!calc) return !instead;
  const find = (key: string) => fields.find((f) => f.key === key);
  // One that would read itself, however far, never ends.
  const seen = new Set<string>();
  const reaches = (key: string): boolean => {
    if (key === field.key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    const f = find(key);
    return !!f && [...readsOf(f), ...sharesIn(f)].some(reaches);
  };
  if (readsOf(field).some(reaches)) return false;
  if ('group' in calc) return field.kind === 'lines' && groupHolds(field, calc, fields);
  // What is added up from elsewhere is said by nobody here.
  if ('gather' in calc) return !instead;
  if (instead && find(instead)?.kind !== field.kind) return false;
  if ('sum' in calc) {
    const from = find(calc.sum);
    const column = from?.kind === 'lines' ? from.columns.find((c) => c.key === calc.of) : undefined;
    return !!column && counts(column) && column.kind === field.kind;
  }
  return operationHolds(field, calc, find);
}

/** Refuses fields that lean on what is not there, or on what cannot answer. */
export function checkShape(stored: StoredField[]): void {
  const fields = stored.filter((f) => !f.archived);
  for (const f of fields) {
    const wrong = (what: Wrong, column?: string): never => {
      throw new KeteError(what, 422, {
        key: f.key,
        field: column ? `${f.label}, ${column}` : f.label,
      });
    };
    if (!showHolds(f, fields)) wrong('show_wrong');
    if (!startHolds(f, fields)) wrong('start_wrong');
    if (!calcHolds(f, fields)) wrong('calc_wrong');
    if (f.kind === 'lines') columnsHold(f.columns, fields, wrong);
  }
}

/** What a field reads of the others, by the property that says so. */
const LEANS = {
  show: (f: Field) => (f.show ?? []).map((c) => c.field),
  start: (f: Field) => ('start' in f && f.start && 'by' in f.start ? [f.start.by] : []),
  calc: readsOf,
} as const;
const leaning = (f: Field, hidden: string[]) =>
  (Object.keys(LEANS) as (keyof typeof LEANS)[]).filter((what) =>
    LEANS[what](f).some((key) => hidden.includes(key)),
  );

/** A field without a word of those someone cannot see. A calculated one still says that it is. */
export function told<F extends Field>(field: F, hidden: string[]): F {
  if (!hidden.length) return field;
  const left: Record<string, unknown> = { ...field };
  for (const what of leaning(field, hidden)) {
    if (what === 'calc')
      left['calc'] =
        field.kind === 'lines' ? { group: '', by: '', take: [] } : { do: 'add', of: [] };
    else delete left[what];
  }
  return left as F;
}

/** What someone could not see of a field is kept as it was, whatever they made of the rest. */
export function keepUnseen(
  access: Access,
  model: string,
  before: StoredField[],
  after: StoredField[],
) {
  const hidden = hiddenKeys(access, model);
  if (!hidden.length) return after;
  return after.map((f) => {
    const old = before.find((o) => o.key === f.key);
    if (!old || old.kind !== f.kind) return f;
    const kept = leaning(old, hidden).map((what) => [what, (old as Record<string, unknown>)[what]]);
    return { ...f, ...(Object.fromEntries(kept) as object) } as StoredField;
  });
}

/** Whether a value read elsewhere could ever enter here: said when a model is shaped. */
export const mayHold = (to: Field | Column, from: Field): boolean => {
  const kinds: Record<string, string[]> = {
    text: ['text', 'choice', 'serial', 'date'],
    number: ['number'],
    money: ['money', 'number'],
  };
  const same = (kinds[to.kind] ?? [to.kind]).includes(from.kind);
  if (to.kind === 'link' && from.kind === 'link') return to.model === from.model;
  return same;
};
