import { currentLocale } from '../../i18n/index.ts';

/** A number as people write it, `1 200,5` or `1200.5`; null when it is not one. */
export function asNumber(text: string): number | null {
  const plain = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d*\.?\d+$/.test(plain) ? Number(plain) : null;
}
/** The same, to be written again. */
export const asText = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? ''
    : currentLocale() === 'fr'
      ? String(n).replace('.', ',')
      : String(n);
