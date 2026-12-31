import { KeteError } from '@kete/core';
import { type AppFile, readApp } from '../shape.ts';
import { contentTeam } from './content-team.ts';
import { equipment } from './equipment.ts';
import { events } from './events.ts';
import { firstLoop } from './first-loop.ts';
import { hiring } from './hiring.ts';
import { making } from './making.ts';
import { meetings } from './meetings.ts';
import { projects } from './projects.ts';
import { sales } from './sales.ts';
import { spending } from './spending.ts';

type Locale = 'fr' | 'en';
/** Files like any other, in both languages. Checked like one that comes from outside. */
const READY = {
  'first-loop': firstLoop,
  projects,
  sales,
  making,
  'content-team': contentTeam,
  meetings,
  spending,
  hiring,
  events,
  equipment,
};

export const readyApps = (locale: Locale): { key: string; file: AppFile }[] =>
  Object.entries(READY).map(([key, of]) => ({
    key,
    file: readApp({ ...of(locale), from: key }),
  }));

export function ready(key: string, locale: Locale): AppFile {
  if (!Object.hasOwn(READY, key)) throw new KeteError('app_unknown', 404);
  return readApp({ ...READY[key as keyof typeof READY](locale), from: key });
}
