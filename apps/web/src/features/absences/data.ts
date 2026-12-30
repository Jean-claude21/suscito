import type { Absence } from '../../../../server/src/features/absences/index.ts';
import { type AskJ, call, type Json, useCompany, useDo, useRead } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';

export type AbsenceJ = Json<Absence>;
type Told = AbsenceJ & { decided: AskJ[] };
export interface Mine {
  /** One's own, from the day it is set. */
  own: Told | null;
  /** Those one stands in for now. */
  instead: AbsenceJ[];
  /** The last one, until what was decided is read. */
  back: Told | null;
}
export const useAbsence = () => useRead<Mine>(['absence'], '/absence');
export const useAbsences = () => useRead<AbsenceJ[]>(['absences'], '/absences');

const THEN = ['absence', 'absences', 'requests'];
export const useBack = () =>
  useDo<string>((path, who) => call('DELETE', `${path}/members/${who}/absence`), { then: THEN });
export interface Away {
  standIn: string;
  from: string | null;
  until: string | null;
}
export const useAway = (who: string) =>
  useDo<Away>((path, away) => call('PUT', `${path}/members/${who}/absence`, away), {
    then: THEN,
    quiet: true,
  });
export const useReadBack = () =>
  useDo<void>((path) => call('POST', `${path}/absence/read`), { then: ['absence'] });

/** « 29 décembre », without the year when it is this one. */
export const dayOf = (day: string) => {
  const d = new Date(`${day}T12:00`);
  return d.toLocaleDateString(currentLocale(), {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
};
/** What it says of itself, in a few words: who, and until when. */
export function useAbsenceText() {
  const { me } = useCompany();
  return ({ person, beganAt, from, until }: AbsenceJ, name: string): string => {
    const days = { name, from: from ? dayOf(from) : '', until: until ? dayOf(until) : '' };
    const who = person === me.id ? 'away_you' : 'away_they';
    if (!beganAt) return t(until ? `${who}_will` : `${who}_will_open`, days);
    return t(until ? `${who}_until` : `${who}_open`, days);
  };
}
