import { KeteError } from '@kete/core';
import { type AppFile, readApp } from '../shape.ts';
import { contentTeam } from './content-team.ts';
import { firstLoop } from './first-loop.ts';
import { meetings } from './meetings.ts';

type Locale = 'fr' | 'en';
/** Files like any other, in both languages. Checked like one that comes from outside. */
const READY = { 'first-loop': firstLoop, 'content-team': contentTeam, meetings };

export const readyApps = (locale: Locale): { key: string; file: AppFile }[] =>
  Object.entries(READY).map(([key, of]) => ({ key, file: readApp(of(locale)) }));

export function ready(key: string, locale: Locale): AppFile {
  if (!Object.hasOwn(READY, key)) throw new KeteError('app_unknown', 404);
  return readApp(READY[key as keyof typeof READY](locale));
}
