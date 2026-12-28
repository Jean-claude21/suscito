import { locale, t } from './texts.ts';

// Dates, numbers and sizes, in the reader's way.
const day = (value: string | Date) => new Date(value);
export const clock = (at: string) =>
  day(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/** The hour for today, the day before that. */
export function when(at: string): string {
  const d = day(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return clock(at);
  return d.toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
/** « Today », « Yesterday », then the date. */
export function dayName(at: string): string {
  const d = day(at);
  const now = new Date();
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return t('today');
  if (d.toDateString() === before.toDateString()) return t('yesterday');
  return d.toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
export const fullDate = (at: string) =>
  day(at).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
/** A day without its hour. */
export const longDay = (at: string) => day(at).toLocaleString(locale(), { dateStyle: 'long' });
export const money = (amount: string, currency: string) =>
  new Intl.NumberFormat(locale(), { style: 'currency', currency }).format(Number(amount));
export const number = (n: number) =>
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 6 }).format(n);
export function size(bytes: number): string {
  const [n, unit] =
    bytes < 1000
      ? [bytes, 'byte']
      : bytes < 1e6
        ? [bytes / 1000, 'kilobyte']
        : [bytes / 1e6, 'megabyte'];
  return new Intl.NumberFormat(locale(), {
    style: 'unit',
    unit,
    unitDisplay: unit === 'byte' ? 'long' : 'short',
    maximumFractionDigits: n < 10 && unit !== 'byte' ? 1 : 0,
  }).format(n);
}
/** « 45 s », « 2 min 05 ». */
export const lasted = (seconds: number) =>
  seconds < 60
    ? `${Math.max(0, Math.floor(seconds))} s`
    : `${Math.floor(seconds / 60)} min ${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
