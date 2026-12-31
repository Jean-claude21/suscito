import { describe, expect, it } from 'vitest';
import { dueAt } from './due.ts';

const now = new Date('2026-05-04T10:20:00Z');
const at = (after: object, date?: unknown, zone = 'Europe/Paris') =>
  dueAt(after as never, now, zone, date)?.toISOString();

describe('when a step that waits is due', () => {
  it('counts from now, to the full hour that follows', () => {
    expect(at({ n: 2, unit: 'hour' })).toBe('2026-05-04T13:00:00.000Z');
    expect(at({ n: 3, unit: 'day' })).toBe('2026-05-07T11:00:00.000Z');
  });
  it('counts from a date, before or after, in the morning there', () => {
    expect(at({ n: 7, unit: 'day', from: 'due' }, '2026-05-10')).toBe('2026-05-17T06:00:00.000Z');
    expect(at({ n: -3, unit: 'day', from: 'due' }, '2026-05-10')).toBe('2026-05-07T06:00:00.000Z');
    expect(at({ n: 0, unit: 'day', from: 'due' }, '2026-05-10', 'Asia/Tokyo')).toBe(
      '2026-05-09T23:00:00.000Z',
    );
  });
  it('keeps the hour of a date that has one, and the hour of the wall when clocks change', () => {
    expect(at({ n: -2, unit: 'hour', from: 'at' }, '2026-05-10T15:30')).toBe(
      '2026-05-10T12:00:00.000Z',
    );
    expect(at({ n: 1, unit: 'day', from: 'at' }, '2026-10-24T09:00')).toBe(
      '2026-10-25T08:00:00.000Z',
    );
  });
  it('waits for nothing without a date', () => {
    expect(at({ n: 7, unit: 'day', from: 'due' })).toBeUndefined();
  });
});
