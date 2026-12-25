import { useSyncExternalStore } from 'react';
import { keep } from '../keep.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';

export type Key = keyof typeof fr;
export type Locale = 'fr' | 'en';
/** French puts a space before some marks: it never opens a line. */
const tied = (texts: typeof fr) =>
  Object.fromEntries(
    Object.entries(texts).map(([k, v]) => [
      k,
      v.replace(/ (?=[?!:;»%])/g, '\u00a0').replace(/« /g, '«\u00a0'),
    ]),
  ) as typeof fr;
const TEXTS: Record<Locale, Record<Key, string>> = { fr: tied(fr), en };

let locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'fr';
const heard = new Set<() => void>();

export const currentLocale = () => locale;
export function setLocale(next: Locale) {
  if (next === locale) return;
  locale = next;
  document.documentElement.lang = next;
  keep('lang', next);
  heard.forEach((tell) => tell());
}
/** The whole tree is drawn again when it changes. */
export const useLocale = () =>
  useSyncExternalStore((tell) => {
    heard.add(tell);
    return () => heard.delete(tell);
  }, currentLocale);

/** `{n}` is replaced; `{n|one|many}` chooses by the number. */
export function t(key: Key, params: Record<string, string | number> = {}): string {
  return TEXTS[locale][key].replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, name, one, many) => {
    const value = params[name] ?? '';
    if (one === undefined) return String(value);
    const alone = locale === 'fr' ? Number(value) < 2 : Number(value) === 1;
    return alone ? one : many;
  });
}
export const has = (key: string): key is Key => key in fr;

// ---- dates and numbers, in the reader's way
const day = (value: string | Date) => new Date(value);
export const clock = (at: string) =>
  day(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
/** The hour for today, the day before that. */
export function when(at: string): string {
  const d = day(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return clock(at);
  return d.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
export const fullDate = (at: string) =>
  day(at).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' });
export const money = (amount: string, currency: string) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(amount));
export const number = (n: number) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(n);
