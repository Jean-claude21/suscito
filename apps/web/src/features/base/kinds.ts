import type { FieldKind } from '@kete/base';

/** One short value, that a record may have to itself. The module `base` checks the same. */
export const canBeUnique = (d: {
  kind: FieldKind;
  long?: boolean | undefined;
  multiple?: boolean | undefined;
}) =>
  (d.kind === 'text' && !d.long) ||
  d.kind === 'number' ||
  d.kind === 'date' ||
  (d.kind === 'link' && !d.multiple);

/** What a field of one kind may take from a field of another record. */
const TAKES: Partial<Record<FieldKind, FieldKind[]>> = {
  text: ['text', 'choice', 'serial', 'date'],
  number: ['number'],
  money: ['money', 'number'],
};
export const takes = (kind: FieldKind, from: FieldKind) => (TAKES[kind] ?? [kind]).includes(from);

const NAMES = new Map<string, Intl.DisplayNames>();
const nameOf = (code: string) => {
  const { lang } = document.documentElement;
  if (!NAMES.has(lang)) NAMES.set(lang, new Intl.DisplayNames([lang], { type: 'currency' }));
  return NAMES.get(lang)!.of(code) ?? code;
};
/** Every currency, by its name for who reads. */
export const currencies = (): [string, string][] =>
  Intl.supportedValuesOf('currency')
    .map((code): [string, string] => [code, nameOf(code)])
    .sort((a, b) => a[1].localeCompare(b[1]));
