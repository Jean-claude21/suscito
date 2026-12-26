import { expect, it } from 'vitest';
import { dayRange } from './days.ts';

it('reads a day as a person means it, always from its first to its last day', () => {
  // A Thursday, near the end of a year.
  const range = (value: string) => {
    const r = dayRange(value, '2026-12-31');
    return r && [r.first, r.last];
  };
  expect(range('today')).toEqual(['2026-12-31', '2026-12-31']);
  expect(range('today+1')).toEqual(['2027-01-01', '2027-01-01']);
  expect(range('week')).toEqual(['2026-12-28', '2027-01-03']);
  expect(range('week-1')).toEqual(['2026-12-21', '2026-12-27']);
  expect(range('month')).toEqual(['2026-12-01', '2026-12-31']);
  expect(range('month+2')).toEqual(['2027-02-01', '2027-02-28']);
  expect(range('year-1')).toEqual(['2025-01-01', '2025-12-31']);
  expect(range('2026-05-04')).toEqual(['2026-05-04', '2026-05-04']);
  expect(dayRange('2026-05-04T10:30')?.exact).toBe(true);
  for (const no of ['2026-02-30', 'tomorrow', 'today+', 'day', ''])
    expect(dayRange(no, '2026-12-31')).toBeUndefined();
});
