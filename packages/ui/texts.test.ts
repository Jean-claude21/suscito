import { afterEach, expect, test, vi } from 'vitest';
import { texts } from './texts.ts';

afterEach(() => vi.unstubAllGlobals());
const read = (lang: string) => vi.stubGlobal('document', { documentElement: { lang } });
const t = texts({
  fr: { made: '{n|Une fiche|{n} fiches} dans « {model} »', left: '{n} {n|jour|jours}' },
  en: { made: '{n|One record|{n} records} in “{model}”', left: '{n} {n|day|days}' },
});

test('one or several, with or without the number inside', () => {
  read('fr');
  expect(t('made', { n: 1, model: 'Lieux' })).toBe('Une fiche dans «\u00a0Lieux\u00a0»');
  expect(t('made', { n: 3, model: 'Lieux' })).toBe('3 fiches dans «\u00a0Lieux\u00a0»');
  expect([0, 1, 2].map((n) => t('left', { n }))).toEqual(['0 jour', '1 jour', '2 jours']);
  read('en');
  expect(t('made', { n: 1, model: 'Places' })).toBe('One record in “Places”');
  expect([0, 1, 2].map((n) => t('left', { n }))).toEqual(['0 days', '1 day', '2 days']);
});
test('a value that looks like a choice is only text', () => {
  read('fr');
  expect(t('made', { n: 1, model: '{n}' })).toContain('{n}');
});
