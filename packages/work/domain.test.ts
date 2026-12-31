import { describe, expect, it } from 'vitest';
import { rightOf, standing, wakeUp } from './domain.ts';

const v = (name: string, version: number, run: string | null = null) => ({ name, version, run });

describe('waking', () => {
  it('waits for all, or for any', () => {
    const all = { facts: ['b', 'a'], mode: 'all' } as const;
    const wake = { facts: [...all.facts], mode: all.mode };
    expect(wakeUp(wake, 'a', [v('a', 1)])).toBeUndefined();
    expect(wakeUp(wake, 'a', [v('a', 1), v('a', 2), v('b', 1)])).toEqual([
      { name: 'a', version: 2 },
      { name: 'b', version: 1 },
    ]);
    expect(wakeUp({ facts: ['a', 'b'], mode: 'any' }, 'b', [v('a', 1), v('b', 3)])).toEqual([
      { name: 'b', version: 3 },
    ]);
    expect(wakeUp({ facts: ['a'], mode: 'any' }, 'c', [v('c', 1)])).toBeUndefined();
  });
});

describe('standing', () => {
  const runs = [
    { id: 'read1', woken: [{ name: 'message', version: 1 }] },
    { id: 'price', woken: [{ name: 'need', version: 1 }] },
  ];
  it('holds what rests on something being worked out again', () => {
    const now = standing([v('message', 1), v('message', 2), v('need', 1, 'read1')], runs);
    expect(now.get('read1')).toBe('stale');
    expect(now.get('price')).toBe('held');
  });
  it('frees it when the same comes back, and drops it when it changed', () => {
    const again = [...runs, { id: 'read2', woken: [{ name: 'message', version: 2 }] }];
    const messages = [v('message', 1), v('message', 2)];
    expect(standing([...messages, v('need', 1, 'read2')], again).get('price')).toBe('fresh');
    expect(
      standing([...messages, v('need', 1, 'read1'), v('need', 2, 'read2')], again).get('price'),
    ).toBe('stale');
  });
  it('ends on a circle', () => {
    const circle = [
      { id: 'x', woken: [{ name: 'b', version: 1 }] },
      { id: 'y', woken: [{ name: 'a', version: 1 }] },
    ];
    expect(standing([v('a', 1, 'x'), v('b', 1, 'y')], circle).get('x')).toBe('fresh');
  });
});

it('asks when no rule was given, and the attribution wins', () => {
  expect(rightOf('send', { rights: {} })).toBe('ask');
  expect(rightOf('send', { rights: { send: 'alone' } }, { rights: { send: 'never' } })).toBe(
    'never',
  );
});
