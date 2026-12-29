// From what someone wrote in a cell to a value, and back. Nothing is guessed: what cannot be read is said.
import type { Field, StoredField } from './fields.ts';
import { asField, type Line, readValue, type Value } from './values.ts';

export type Lang = 'fr' | 'en';
/** How the numbers and the days of a column are written. */
export interface Written {
  days?: 'dmy' | 'mdy' | undefined;
  decimal?: ',' | '.' | undefined;
}
/** What the words of links and of people stand for. Several: nobody can tell which. */
export interface Names {
  /** By model, then by name. */
  links: Map<string, Map<string, string[]>>;
  who: Map<string, string[]>;
}
export type Misread =
  | 'unreadable'
  | 'not_an_option'
  | 'nobody'
  | 'no_such_record'
  /** Several records, or several people, have this name. */
  | 'several'
  | 'too_long';

export const folded = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u00a0\u202f\s]+/g, ' ')
    .trim()
    .toLowerCase();

const YES = new Set(['oui', 'yes', 'vrai', 'true', 'x', '1', 'ok', '✓', '✔', '☑']);
const NO = new Set(['non', 'no', 'faux', 'false', '0', '✗', '☐']);

/** Months as they are written, whole or short, in both languages. */
const MONTHS = new Map(
  (['fr', 'en'] as const).flatMap((lang) =>
    (['long', 'short'] as const).flatMap((month) =>
      Array.from({ length: 12 }, (_, i): [string, number] => [
        folded(
          new Date(Date.UTC(2026, i, 1)).toLocaleDateString(lang, { month, timeZone: 'UTC' }),
        ).replace('.', ''),
        i + 1,
      ]),
    ),
  ),
);

const PARTS = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})(?:[ T,]+(.+))?$/;
const two = (n: number | string) => String(n).padStart(2, '0');
const year = (y: string) => (y.length === 4 ? y : String(Number(y) < 70 ? 2000 + +y : 1900 + +y));

function hourOf(text: string | undefined): string | undefined {
  if (!text) return '';
  const m = /^(\d{1,2})[:h](\d{2})?(?::\d{2}(?:\.\d+)?)?(?: ?([ap])\.?m\.?)?Z?$/i.exec(text.trim());
  if (!m) return undefined;
  const half = m[3]?.toLowerCase();
  const hour = half ? (Number(m[1]) % 12) + (half === 'p' ? 12 : 0) : Number(m[1]);
  return `T${two(hour)}:${m[2] ?? '00'}`;
}
function dayOf(text: string, days: 'dmy' | 'mdy'): string | undefined {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(.+))?$/.exec(text);
  const written = PARTS.exec(text);
  const named =
    /^(?:\p{L}+\.?,? )?(\d{1,2})(?:er|st|nd|rd|th)?[ -](\p{L}+)\.?,?[ -](\d{4}|\d{2})(?:[ ,]+(.+))?$/u.exec(
      folded(text),
    );
  const english = /^(\p{L}+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})(?:[ ,]+(.+))?$/u.exec(
    folded(text),
  );
  const [y, m, d, h] = iso
    ? [iso[1]!, iso[2]!, iso[3]!, iso[4]]
    : written
      ? days === 'dmy'
        ? [year(written[3]!), written[2]!, written[1]!, written[4]]
        : [year(written[3]!), written[1]!, written[2]!, written[4]]
      : named
        ? [year(named[3]!), MONTHS.get(named[2]!) ?? 0, named[1]!, named[4]]
        : english
          ? [english[3]!, MONTHS.get(english[1]!) ?? 0, english[2]!, english[4]]
          : [];
  const hour = hourOf(h);
  return y && hour !== undefined ? `${y}-${two(m!)}-${two(d!)}${hour}` : undefined;
}

function numberOf(text: string, decimal: ',' | '.'): string | undefined {
  // Between brackets, an accountant means less than nothing.
  const bare = text.replace(/[\s'’]/g, '').replace(/^\((.+)\)$/, '-$1');
  const other = decimal === ',' ? '.' : ',';
  const m = /^([+-]?)([\d.,]+)$/.exec(bare);
  if (!m) return undefined;
  const [whole = '', part, more] = m[2]!.split(decimal);
  if (more !== undefined || part?.includes(other)) return undefined;
  const groups = whole.split(other);
  // Thousands go by three, or it is not what it seems.
  if (groups.length > 1 && !groups.slice(1).every((g) => g.length === 3)) return undefined;
  if (!groups.join('') && !part) return undefined;
  return `${m[1] === '-' ? '-' : ''}${groups.join('') || '0'}${part ? `.${part}` : ''}`;
}

const SIGNS: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '¥': 'JPY', $us: 'USD' };
/** An amount and its currency, before or after, by its sign or its code. */
function moneyOf(text: string, decimal: ',' | '.') {
  const m =
    /^([-+(]?)\s*(\p{Sc}|[A-Z]{3})?\s*([-+(]?[\d\s.,'’]+\)?)\s*(\p{Sc}US|\p{Sc}|[A-Z]{3})?(\)?)$/iu.exec(
      text,
    );
  if (!m) return undefined;
  const amount = numberOf(`${m[1]}${m[3]!.trim()}${m[5]}`, decimal);
  const sign = m[2] ?? m[4];
  const currency = sign && (SIGNS[sign.toLowerCase()] ?? sign.toUpperCase());
  if (!amount || (currency && !/^[A-Z]{3}$/.test(currency))) return undefined;
  return { amount, ...(currency && { currency }) };
}

/** How this column is written, from all of it. `unsure`: nothing in it tells the day from the month. */
export function writtenIn(
  field: Field | undefined,
  texts: string[],
  lang: Lang,
  days: 'dmy' | 'mdy',
): Written & { unsure?: boolean } {
  if (field?.kind === 'date') {
    const parts = texts.flatMap((x) => {
      const m = PARTS.exec(x);
      return m ? [[Number(m[1]), Number(m[2])] as const] : [];
    });
    if (parts.some(([a]) => a > 12)) return { days: 'dmy' };
    if (parts.some(([, b]) => b > 12)) return { days: 'mdy' };
    return { days, ...(parts.some(([a, b]) => a !== b) && { unsure: true }) };
  }
  if (field?.kind !== 'number' && field?.kind !== 'money') return {};
  const ends = (sign: string) =>
    texts.some((x) => {
      const at = x.lastIndexOf(sign);
      if (at < 0) return false;
      const after = /^\d*/.exec(x.slice(at + 1))![0].length;
      const both = x.lastIndexOf(sign === ',' ? '.' : ',') >= 0;
      // Followed by three digits, it may as well cut thousands.
      return both ? at > x.lastIndexOf(sign === ',' ? '.' : ',') : after !== 3;
    });
  if (ends(',')) return { decimal: ',' };
  if (ends('.')) return { decimal: '.' };
  return { decimal: lang === 'fr' ? ',' : '.' };
}

/** A cell as a value of this field, or why not. */
export function readCell(
  field: Field,
  text: string,
  written: Written,
  names: Names,
): { value: Value } | { wrong: Misread; what?: string } {
  const done = (raw: unknown): { value: Value } | { wrong: Misread } => {
    const value = readValue(field, raw);
    return value === undefined ? { wrong: 'unreadable' } : { value };
  };
  /** One name, or several one after the other when the field takes them. */
  const named = (find: (name: string) => string[], none: Misread) => {
    const whole = find(folded(text));
    const many = 'multiple' in field && field.multiple;
    const parts = whole.length || !many ? [text] : text.split(/[,;\n]/).filter((x) => x.trim());
    const ids: string[] = [];
    for (const part of parts) {
      const found = find(folded(part));
      if (found.length !== 1)
        return { wrong: found.length ? ('several' as const) : none, what: part.trim() };
      ids.push(found[0]!);
    }
    return done(many ? ids : ids[0]);
  };
  switch (field.kind) {
    case 'text': {
      if (!field.long && text.length > 500) return { wrong: 'too_long' };
      return done(field.long ? text : text.replace(/\s*\n\s*/g, ' '));
    }
    case 'number': {
      const unit = field.unit && text.toLowerCase().endsWith(field.unit.toLowerCase());
      const bare = unit ? text.slice(0, -field.unit!.length) : text.replace(/\s*%$/, '');
      const read = numberOf(bare, written.decimal ?? '.');
      return done(read === undefined ? undefined : Number(read));
    }
    case 'money':
      return done(moneyOf(text, written.decimal ?? '.'));
    case 'date': {
      const day = dayOf(text, written.days ?? 'dmy');
      return done(field.time ? day : day?.slice(0, 10));
    }
    case 'choice':
      return named(
        (n) => field.options.filter((o) => folded(o) === n).slice(0, 1),
        'not_an_option',
      );
    case 'checkbox': {
      const said = folded(text);
      return done(YES.has(said) ? true : NO.has(said) ? false : undefined);
    }
    case 'link':
      return named((n) => names.links.get(field.model)?.get(n) ?? [], 'no_such_record');
    case 'who':
      return named((n) => names.who.get(n) ?? [], 'nobody');
    default:
      return { wrong: 'unreadable' };
  }
}

/** A value as a spreadsheet of this language reads it; read again, it is the same. */
export function writeCell(
  field: StoredField,
  value: Value | undefined,
  lang: Lang,
  titles: Map<string, string>,
): string {
  if (value === undefined) return '';
  const number = (text: string) => (lang === 'fr' ? text.replace('.', ',') : text);
  switch (field.kind) {
    case 'link':
    case 'who':
    case 'file':
      return [value]
        .flat()
        .map((id) => titles.get(String(id)) ?? '')
        .filter(Boolean)
        .join(', ');
    // A line is a line, its cells apart.
    case 'lines':
      return (value as Line[])
        .map((l) =>
          field.columns.map((c) => writeCell(asField(c), l[c.key], lang, titles)).join(' | '),
        )
        .join('\n');
    case 'checkbox':
      return { fr: ['non', 'oui'], en: ['no', 'yes'] }[lang][Number(value)]!;
    case 'number':
      return number(String(value));
    case 'money': {
      const { amount, currency } = value as { amount: string; currency: string };
      // Its column says the currency; one that differs says its own.
      return number(amount) + (currency === field.currency ? '' : ` ${currency}`);
    }
    case 'date':
      return String(value).replace('T', ' ');
    default:
      return Array.isArray(value) ? value.join(', ') : String(value);
  }
}
/** What a column is called: with its currency, that its cells leave out. */
export const headOf = (field: StoredField) =>
  field.kind === 'money' ? `${field.label} (${field.currency})` : field.label;
