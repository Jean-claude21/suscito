// A value: what a field accepts, and what is kept of it.
import { isDeepStrictEqual } from 'node:util';
import { worked } from '@kete/sums';
import { type Column, type Field, isDerived } from './fields.ts';
import { comesWhenShown, isShown } from './form.ts';

type Money = { amount: string; currency: string };
/** One line of a field made of lines: what is empty is absent. */
export type Line = Record<string, string | number | boolean | Money>;
/** A value as stored. A cleared value is removed, never kept as null. */
export type Value = string | number | boolean | string[] | Money | Line[];
export type Values = Record<string, Value>;

export type ValueProblem = {
  code: 'unknown_field' | 'required' | 'bad_value';
  key: string;
  /** What would be accepted, so an agent can correct itself. */
  expected?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function realDay(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/** An exact amount as text with two decimals: never a float that rounds. */
export function exactAmount(raw: unknown): string | undefined {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(text);
  return m ? `${m[1]}${m[2]!.replace(/^0+(?=\d)/, '')}.${(m[3] ?? '').padEnd(2, '0')}` : undefined;
}

/** Nobody reads more lines than that on one record. */
const LINES = 200;
const ALONE = 'nothing: it is worked out by itself, leave it out';
/** A column, read as a field would be. */
export const asField = (c: Column): Field =>
  ({
    ...c,
    start: undefined,
    calc: undefined,
    format: 'plain',
    long: false,
    multiple: false,
    time: false,
  }) as unknown as Field;

/** What a field accepts, in words an agent can follow. */
export function expected(field: Field): string {
  if (isDerived(field)) return ALONE;
  switch (field.kind) {
    case 'text':
      return field.format === 'plain' ? 'text' : `text, ${field.format}`;
    case 'number':
      return `number${field.min === undefined ? '' : `, at least ${field.min}`}${field.max === undefined ? '' : `, at most ${field.max}`}`;
    case 'money':
      return `amount such as 1250.50, in ${field.currency}`;
    case 'date':
      return field.time ? 'YYYY-MM-DDTHH:MM' : 'YYYY-MM-DD';
    case 'choice':
      return `${field.multiple ? 'some of' : 'one of'}: ${field.options.join(', ')}`;
    case 'checkbox':
      return 'true or false';
    case 'link':
      return field.multiple ? 'list of record ids' : 'record id';
    case 'file': {
      const what = field.pictures ? 'picture' : 'file';
      return field.multiple ? `list of ids of ${what}s` : `id of a ${what}`;
    }
    case 'who':
      return field.multiple ? 'list of ids of people or agents' : 'id of a person or an agent';
    case 'lines':
      return `the whole list of lines, ${LINES} at most, each with: ${field.columns
        .filter((c) => !(c.kind === 'number' || c.kind === 'money') || !c.calc)
        .map((c) => `${c.key} (${expected(asField(c))}${c.required ? ', required' : ''})`)
        .join('; ')}`;
    case 'serial':
      return ALONE;
  }
}

/** Checks one value; returns its stored form, or undefined when the field refuses it. */
export function readValue(field: Field, raw: unknown): Value | undefined {
  switch (field.kind) {
    case 'text': {
      if (typeof raw !== 'string') return undefined;
      const text = raw.replace(/\r\n/g, '\n').trim();
      if (!text || text.length > (field.long ? 20_000 : 500)) return undefined;
      if (!field.long && text.includes('\n')) return undefined;
      if (field.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return undefined;
      if (field.format === 'phone' && text.replace(/\D/g, '').length < 5) return undefined;
      if (field.format === 'url' && !/^https?:\/\/\S+$/i.test(text)) return undefined;
      return field.format === 'email' ? text.toLowerCase() : text;
    }
    case 'number':
      return typeof raw === 'number' &&
        Number.isFinite(raw) &&
        raw >= (field.min ?? -Infinity) &&
        raw <= (field.max ?? Infinity)
        ? raw
        : undefined;
    case 'money': {
      const given =
        typeof raw === 'object' && raw !== null
          ? (raw as { amount?: unknown; currency?: unknown })
          : { amount: raw, currency: field.currency };
      const amount = exactAmount(given.amount);
      const currency = given.currency ?? field.currency;
      return amount && typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)
        ? { amount, currency }
        : undefined;
    }
    case 'date': {
      if (typeof raw !== 'string') return undefined;
      const [day = '', hour] = raw.trim().split('T');
      if (!realDay(day)) return undefined;
      if (!field.time) return hour === undefined ? day : undefined;
      if (hour === undefined) return `${day}T00:00`;
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(hour) ? `${day}T${hour}` : undefined;
    }
    case 'choice': {
      const list = field.multiple ? raw : [raw];
      if (!Array.isArray(list) || !list.length) return undefined;
      if (!list.every((x) => field.options.includes(x as string))) return undefined;
      return field.multiple ? [...new Set(list as string[])] : (list[0] as string);
    }
    case 'checkbox':
      return typeof raw === 'boolean' ? raw : undefined;
    case 'file':
    case 'who':
    case 'link': {
      const list = field.multiple ? raw : [raw];
      if (!Array.isArray(list) || !list.length || list.length > 200) return undefined;
      if (!list.every((x) => typeof x === 'string' && UUID.test(x))) return undefined;
      const ids = [...new Set((list as string[]).map((x) => x.toLowerCase()))];
      return field.multiple ? ids : ids[0]!;
    }
    case 'lines':
      return readLines(field.columns, raw).lines;
    case 'serial':
      return undefined;
  }
}

const isMoney = (v: unknown): v is Money => typeof v === 'object' && v !== null && 'amount' in v;

/** Reads lines whole, or says what is wrong and where. Empty lines are left out. */
export function readLines(columns: Column[], raw: unknown): { lines?: Line[]; wrong?: string } {
  if (!Array.isArray(raw)) return { wrong: 'a list of lines' };
  const lines: Line[] = [];
  const given: Record<string, unknown>[] = [];
  for (const [i, one] of raw.entries()) {
    const at = `line ${i + 1}`;
    if (typeof one !== 'object' || one === null || Array.isArray(one))
      return { wrong: `${at}: an object` };
    const line: Line = {};
    for (const [key, value] of Object.entries(one as Record<string, unknown>)) {
      const column = columns.find((c) => c.key === key);
      if (!column)
        return { wrong: `${at}: no column "${key}", only ${columns.map((c) => c.key).join(', ')}` };
      if (
        value === null ||
        value === undefined ||
        value === '' ||
        ('calc' in column && column.calc)
      )
        continue;
      const read = readValue(asField(column), value);
      if (
        read === undefined ||
        (column.kind === 'money' && isMoney(read) && read.currency !== column.currency)
      )
        return { wrong: `${at}, ${key}: ${expected(asField(column))}` };
      line[key] = read as Line[string];
    }
    // A box left unchecked is no reason to keep a line.
    if (!Object.values(line).some((v) => v !== false)) continue;
    const missing = columns.find(
      (c) => c.required && line[c.key] === undefined && !('calc' in c && c.calc),
    );
    if (missing) return { wrong: `${at}, ${missing.key}: ${expected(asField(missing))}` };
    lines.push(line);
    given.push(one as Record<string, unknown>);
  }
  if (lines.length > LINES) return { wrong: `${LINES} lines at most` };
  const done = worked(columns, lines).lines as Line[];
  // A share, and what is worked out from one, hangs on what stands beside: only the record knows it.
  const beside = new Set<string>();
  for (const c of columns)
    if ('calc' in c && c.calc)
      if ('share' in c.calc || c.calc.of.some((k) => beside.has(String(k)))) beside.add(c.key);
  // What is calculated may come back as it was read, never otherwise.
  for (const [i, line] of done.entries())
    for (const c of columns) {
      const said = 'calc' in c && c.calc && !beside.has(c.key) ? given[i]![c.key] : undefined;
      if (said === undefined || said === null) continue;
      if (!isDeepStrictEqual(readValue(asField(c), said), line[c.key]))
        return { wrong: `line ${i + 1}, ${c.key}: ${ALONE}` };
    }
  return { lines: done };
}

/**
 * Applies a patch, field by field; `null` clears a value. Returns every problem at once, so whoever
 * fills the form corrects it in one go. A required field is claimed when a record is created, when that
 * very field is cleared, or when an answer makes it show.
 */
export function applyValues(
  fields: Field[],
  current: Values,
  patch: Record<string, unknown>,
  creating = false,
  /** Every field there is, when those above are only what the writer sees. */
  all: Field[] = fields,
): { values: Values; problems: ValueProblem[] } {
  const values: Values = { ...current };
  const problems: ValueProblem[] = [];
  for (const [key, raw] of Object.entries(patch)) {
    const field = fields.find((f) => f.key === key);
    if (!field) {
      problems.push({ code: 'unknown_field', key });
      continue;
    }
    if (isDerived(field)) {
      // Read and sent back as it was: nobody meant to write it.
      if (raw !== null && raw !== undefined && !sameValue(raw, current[key]))
        problems.push({ code: 'bad_value', key, expected: ALONE });
      continue;
    }
    if (
      raw === null ||
      raw === undefined ||
      (typeof raw === 'string' && !raw.trim()) ||
      (field.kind === 'lines' && Array.isArray(raw) && !raw.length)
    ) {
      delete values[key];
      continue;
    }
    if (field.kind === 'lines') {
      const { lines, wrong } = readLines(field.columns, raw);
      if (!lines) problems.push({ code: 'bad_value', key, expected: wrong! });
      else if (lines.length) values[key] = lines;
      else delete values[key];
      continue;
    }
    const value = readValue(field, raw);
    if (value === undefined) problems.push({ code: 'bad_value', key, expected: expected(field) });
    else values[key] = value;
  }
  const shown = (f: Field, given: Values) => isShown(all.find((a) => a.key === f.key) ?? f, given);
  for (const f of fields)
    if (
      f.required &&
      !isDerived(f) &&
      !comesWhenShown(f) &&
      values[f.key] === undefined &&
      shown(f, values) &&
      (creating || f.key in patch || !shown(f, current)) &&
      !problems.some((p) => p.key === f.key)
    )
      problems.push({ code: 'required', key: f.key, expected: expected(f) });
  return { values, problems };
}

/** An amount may be sent back as text or as a number. */
const sameValue = (raw: unknown, kept: Value | undefined) =>
  isDeepStrictEqual(raw, kept) ||
  (isMoney(kept) && exactAmount(isMoney(raw) ? raw.amount : raw) === kept.amount);
