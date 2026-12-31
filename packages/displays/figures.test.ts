import type { Group } from '@kete/base';
import { describe, expect, it, vi } from 'vitest';
import { arranged, ticks } from './figures.ts';
import { following, monday, weeksOf } from './days.ts';

vi.stubGlobal('document', { documentElement: { lang: 'en' } });
const count = { of: 'count' } as const;
const label = (_: number, key: string | null) => key ?? 'none';
const g = (keys: (string | null)[], value: string | null, n = 1): Group => ({
  keys,
  value,
  count: n,
});

describe('groups as a chart', () => {
  it('gives every period its place, and says what has no date', () => {
    const { bars, undated } = arranged(
      [g(['2026-11-01'], '2'), g(['2027-02-01'], '1'), g([null], '3', 3)],
      count,
      { step: 'month', label },
    );
    expect(bars.map((b) => [b.key, b.parts[0]])).toEqual([
      ['2026-11-01', 2],
      ['2026-12-01', 0],
      ['2027-01-01', 0],
      ['2027-02-01', 1],
    ]);
    expect(undated).toBe(3);
  });
  it('an average that was not measured is nothing, not zero', () => {
    const { bars } = arranged(
      [g(['a'], '2'), g(['b'], null)],
      { of: 'average', field: 'x' },
      { label },
    );
    expect(bars.map((b) => b.parts[0])).toEqual([2, null]);
  });
  it('a colour belongs to a value: taking one away moves no other', () => {
    const sure = ['idea', 'ready', 'out'];
    const all = arranged(
      [g(['x', 'out'], '1'), g(['x', 'idea'], '1'), g(['x', 'ready'], '1')],
      count,
      { label, sure },
    );
    const less = arranged([g(['x', 'out'], '1'), g(['x', 'ready'], '1')], count, { label, sure });
    const of = (r: typeof all) => Object.fromEntries(r.series.map((s) => [s.key, s.colour]));
    expect(of(all)).toEqual({ idea: 0, ready: 1, out: 2 });
    expect(of(less)).toEqual({ ready: 1, out: 2 });
  });
  it('beyond six, the others are added up together', () => {
    const { series, bars } = arranged(
      Array.from({ length: 9 }, (_, i) => g(['x', `s${i}`], '2')),
      count,
      { label },
    );
    expect(series).toHaveLength(7);
    expect(series.at(-1)!.colour).toBe(-1);
    expect(bars[0]!.parts).toEqual([2, 2, 2, 2, 2, 2, 6]);
  });
  it.each([
    [0, 7, [0, 2, 4, 6, 8]],
    [-3, 9, [-5, 0, 5, 10]],
    [0, 1234, [0, 500, 1000, 1500]],
  ])('marks from %d to %d', (low, high, marks) => {
    expect(ticks(low, high)).toEqual(marks);
  });
  it('never marks half a record', () => {
    expect(ticks(0, 1, true)).toEqual([0, 1]);
    expect(ticks(0, 9, true)).toEqual([0, 5, 10]);
  });
});

it('weeks begin on Monday, and a month is all of its weeks', () => {
  expect(monday('2027-01-03')).toBe('2026-12-28');
  const weeks = weeksOf('2026-12-26');
  expect([weeks[0]![0], weeks.at(-1)!.at(-1), weeks.length]).toEqual([
    '2026-11-30',
    '2027-01-03',
    5,
  ]);
  expect(following('2026-11-01', 'quarter')).toBe('2027-02-01');
});
