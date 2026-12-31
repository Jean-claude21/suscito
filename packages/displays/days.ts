import { locale } from '@kete/ui';

// Days are texts, `YYYY-MM-DD`, read and written at noon: no hour of the year makes one slip.
const DAY = 86_400_000;
const at = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`);
const text = (d: Date) => d.toISOString().slice(0, 10);

/** The day it is here. */
export function today(): string {
  const d = new Date();
  return text(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12)));
}
export const addDays = (day: string, n: number) => text(new Date(at(day).getTime() + n * DAY));
export const addMonths = (day: string, n: number) => {
  const d = at(day);
  return text(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, 12)));
};
export const daysBetween = (from: string, to: string) =>
  Math.round((at(to).getTime() - at(from).getTime()) / DAY);
export const monday = (day: string) => addDays(day, -((at(day).getUTCDay() + 6) % 7));
export const sayDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  at(day).toLocaleDateString(locale(), { timeZone: 'UTC', ...options });

export type Step = 'day' | 'week' | 'month' | 'quarter' | 'year';
/** The next beginning of a period. */
export const following = (day: string, step: Step) =>
  step === 'day'
    ? addDays(day, 1)
    : step === 'week'
      ? addDays(day, 7)
      : addMonths(day, { month: 1, quarter: 3, year: 12 }[step]);
export function saySpan(day: string, step: Step, short = false): string {
  const year = { year: 'numeric' } as const;
  switch (step) {
    case 'year':
      return sayDay(day, year);
    case 'quarter':
      return `T${Math.floor(at(day).getUTCMonth() / 3) + 1} ${sayDay(day, year)}`.replace(
        /^T/,
        locale() === 'fr' ? 'T' : 'Q',
      );
    case 'month':
      return sayDay(day, short ? { month: 'short' } : { month: 'long', ...year });
    default:
      return sayDay(
        day,
        short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'long', ...year },
      );
  }
}
/** The weeks that a month touches: six at most, each from Monday. */
export function weeksOf(month: string): string[][] {
  const first = monday(`${month.slice(0, 7)}-01`);
  const last = addDays(addMonths(month, 1), -1);
  const weeks: string[][] = [];
  for (let day = first; day <= last; day = addDays(day, 7))
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  return weeks;
}
