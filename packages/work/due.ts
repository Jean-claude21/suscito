// When a step that waits is due. No database here.
import { momentOf } from './clock.ts';
import type { After } from './domain.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A date without an hour is read in the morning. */
const MORNING = 8;

const fullHour = (at: number) => new Date(Math.ceil(at / HOUR) * HOUR);

/**
 * From now, or from a date (`2026-05-04`, or with its hour) as the clocks of this place show it.
 * Always on the hour. Undefined when there is no date to count from.
 */
export function dueAt(
  { n, unit, from }: After,
  now: Date,
  zone: string,
  date?: unknown,
): Date | undefined {
  const long = n * (unit === 'day' ? DAY : HOUR);
  if (from === undefined) return fullHour(now.getTime() + long);
  if (typeof date !== 'string') return undefined;
  const [day = '', hour] = date.split('T');
  const shown = Date.parse(`${day}T${hour ?? `0${MORNING}:00`}:00Z`);
  // By the clocks there: eight in the morning stays so when the hour changes in between.
  return Number.isNaN(shown) ? undefined : fullHour(momentOf(shown + long, zone));
}
