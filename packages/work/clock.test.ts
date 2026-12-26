import { expect, test } from 'vitest';
import { momentOf, nextTime, Time } from './clock.ts';

const next = (time: object, after: string, n = 1) => {
  const read = Time.parse({ on: 'time', zone: 'Europe/Paris', ...time });
  const found: string[] = [];
  let at = new Date(after);
  for (let i = 0; i < n; i++) found.push((at = nextTime(read, at)).toISOString().slice(0, 16));
  return found;
};

test('every day at nine, summer and winter: the hour of the place, not of the server', () => {
  expect(next({ every: 'day', hour: 9 }, '2027-03-27T07:59:59Z', 3)).toEqual([
    '2027-03-27T08:00',
    '2027-03-28T07:00',
    '2027-03-29T07:00',
  ]);
  expect(next({ every: 'day', hour: 9 }, '2027-10-30T07:00:00Z')).toEqual(['2027-10-31T08:00']);
});

test('an hour that spring skips comes once, a little later; one that autumn repeats comes once', () => {
  expect(next({ every: 'day', hour: 2 }, '2027-03-27T12:00:00Z', 2)).toEqual([
    '2027-03-28T01:00',
    '2027-03-29T00:00',
  ]);
  expect(next({ every: 'day', hour: 2 }, '2027-10-30T12:00:00Z', 2)).toEqual([
    '2027-10-31T00:00',
    '2027-11-01T01:00',
  ]);
});

test('some days of the week, and the 31st of short months', () => {
  expect(next({ every: 'week', hour: 8, days: [1, 5] }, '2027-06-02T00:00:00Z', 3)).toEqual([
    '2027-06-04T06:00',
    '2027-06-07T06:00',
    '2027-06-11T06:00',
  ]);
  expect(next({ every: 'month', hour: 9, days: [31] }, '2027-01-31T09:00:00Z', 3)).toEqual([
    '2027-02-28T08:00',
    '2027-03-31T07:00',
    '2027-04-30T07:00',
  ]);
});

test('every hour, on the hour, even where clocks are half an hour away', () => {
  expect(next({ every: 'hour' }, '2027-01-01T10:20:30Z', 2)).toEqual([
    '2027-01-01T11:00',
    '2027-01-01T12:00',
  ]);
  expect(next({ every: 'hour', zone: 'Asia/Kolkata' }, '2027-01-01T10:20:30Z', 2)).toEqual([
    '2027-01-01T10:30',
    '2027-01-01T11:30',
  ]);
});

test('a moment written there', () => {
  expect(new Date(momentOf(Date.UTC(2027, 6, 1, 9), 'America/Montreal')).toISOString()).toBe(
    '2027-07-01T13:00:00.000Z',
  );
});

test('what makes no sense is refused', () => {
  const ok = (time: object) =>
    Time.safeParse({ on: 'time', zone: 'Europe/Paris', every: 'day', ...time }).success;
  expect(ok({})).toBe(true);
  expect(ok({ zone: 'Mars/Base' })).toBe(false);
  expect(ok({ every: 'week' })).toBe(false);
  expect(ok({ every: 'week', days: [8] })).toBe(false);
  expect(ok({ every: 'month', days: [1, 2] })).toBe(false);
  expect(ok({ hour: 24 })).toBe(false);
});
