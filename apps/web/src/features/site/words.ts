import { currentLocale } from '../../i18n/index.ts';
import { wordsEn } from './words.en.ts';
import { wordsFr } from './words.fr.ts';

export const words = () => (currentLocale() === 'fr' ? wordsFr : wordsEn);
/** A sentence with what it is about in it. */
export const said = (sentence: string, name: string, value: string | number) =>
  sentence.replace(`{${name}}`, String(value));
