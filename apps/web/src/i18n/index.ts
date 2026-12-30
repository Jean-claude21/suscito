import { type Locale, texts } from '@kete/ui';
import { useSyncExternalStore } from 'react';
import { keep } from '../shared/keep.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';

export type Key = keyof typeof fr;
export type { Locale } from '@kete/ui';
let locale: Locale = globalThis.document?.documentElement.lang === 'en' ? 'en' : 'fr';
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

export const t = texts<Key>({ fr, en });
export const has = (key: string): key is Key => key in fr;
/** « d’Awa », « de Claire »: what French puts before a name. */
export const ofName = (name: string) =>
  locale === 'fr' ? (/^[aeiouhàâéèêëîïôœùû]/i.test(name) ? `d’${name}` : `de ${name}`) : name;
export { clock, fullDate, money, number, when } from '@kete/ui';
