// When the hour comes, where the person lives. No database here.
import { z } from 'zod';

const zone = z
  .string()
  .max(60)
  .refine((name) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: name });
      return true;
    } catch {
      return false;
    }
  }, 'unknown zone');

/** On the hour, and once an hour at most. */
export const Time = z
  .object({
    on: z.literal('time'),
    every: z.enum(['hour', 'day', 'week', 'month']),
    hour: z.number().int().min(0).max(23).default(9),
    /** Of the week, Monday first (1 to 7); or one of the month (1 to 31). */
    days: z.array(z.number().int().min(1).max(31)).max(7).default([]),
    zone,
  })
  .refine(
    (t) =>
      t.every === 'week'
        ? t.days.length > 0 && t.days.every((d) => d <= 7)
        : t.every !== 'month' || t.days.length === 1,
    'days are missing',
  );
export type Time = z.infer<typeof Time>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** What a clock on the wall shows there, as if it were UTC. */
function wall(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
}

/** From one hour to another, on these days. Past midnight, it belongs to the day it began. */
export const Hours = z
  .object({
    from: z.number().int().min(0).max(23),
    to: z.number().int().min(0).max(23),
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  })
  .refine((h) => h.from !== h.to, 'it never ends');
export type Hours = z.infer<typeof Hours>;

export function isWithin({ from, to, days }: Hours, timeZone: string, at: Date): boolean {
  const there = new Date(wall(at.getTime(), timeZone));
  const [hour, day] = [there.getUTCHours(), there.getUTCDay() || 7];
  if (from < to) return hour >= from && hour < to && days.includes(day);
  return hour >= from ? days.includes(day) : hour < to && days.includes(day === 1 ? 7 : day - 1);
}

/** The moment a clock there shows this. An hour that spring skips is the one after. */
export function momentOf(shown: number, timeZone: string): number {
  const away = (at: number) => wall(at, timeZone) - at;
  const first = shown - away(shown - DAY);
  const second = shown - away(shown + DAY);
  for (const at of [first, second].sort((a, b) => a - b))
    if (wall(at, timeZone) === shown) return at;
  return Math.max(first, second);
}

/** The first time it comes after this moment. */
export function nextTime(time: Time, after: Date): Date {
  const since = after.getTime();
  if (time.every === 'hour') {
    // Where the clock is half an hour away, the hour is theirs.
    const shift = (wall(since, time.zone) - Math.floor(since / 1000) * 1000) % HOUR;
    return new Date((Math.floor((since + shift) / HOUR) + 1) * HOUR - shift);
  }
  const today = Math.floor(wall(since, time.zone) / DAY) * DAY;
  for (let day = today; ; day += DAY) {
    const date = new Date(day);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    const right =
      time.every === 'day' ||
      (time.every === 'week'
        ? time.days.includes(date.getUTCDay() || 7)
        : // The 31st of a month that has none is its last day.
          date.getUTCDate() === Math.min(time.days[0]!, last));
    if (!right) continue;
    const at = momentOf(day + time.hour * HOUR, time.zone);
    if (at > since) return new Date(at);
  }
}
