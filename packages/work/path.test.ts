import { expect, test } from 'vitest';
import type { Condition } from '@kete/base';
import { Attribution } from './domain.ts';
import { MADE, movesFor, writesFor } from './path.ts';

const BILLS = '00000000-0000-4000-8000-000000000001';
/** A step nobody holds, that writes where a bill stands once those hold of it. */
const step = (where: Condition[], stands: string, field?: string) =>
  Attribution.parse({
    name: stands,
    holder: { kind: 'auto' },
    does: { kind: 'change', values: { step: { value: stands } }, who: 'ada' },
    wake: { start: { on: 'record', model: BILLS, where, ...(field && { field }) } },
    result: {
      fact: stands,
      fields: [{ kind: 'link', key: MADE, label: 'Bill', model: BILLS }],
    },
  });
const at = (value: string): Condition => ({ field: 'step', is: 'equal', value });
const left = (is: Condition['is'], value = 0): Condition => ({ field: 'left', is, value });

test('two steps that undo each other are no circle when both cannot be true at once', () => {
  const paid = step([at('sent'), left('until')], 'paid');
  const again = step([at('paid'), left('over')], 'sent');
  expect([writesFor(paid, again), writesFor(again, paid)]).toEqual([false, false]);
  // Nothing tells them apart: they do turn.
  const [one, two] = [step([at('sent')], 'paid'), step([at('paid')], 'sent')];
  expect([writesFor(one, two), writesFor(two, one)]).toEqual([true, true]);
});

test('bounds that meet leave room for both, unless one leaves it out', () => {
  const paid = step([at('sent'), left('until')], 'paid');
  const after = (c: Condition) => writesFor(paid, step([at('paid'), c], 'closed'));
  expect(after(left('from'))).toBe(true);
  expect(after(left('equal'))).toBe(true);
  expect(after(left('under', 5))).toBe(true);
  expect(after(left('equal', 3))).toBe(false);
  expect(after({ field: 'left', is: 'over', than: 'other' })).toBe(true);
});

test('a value written in advance wakes only who waits for it', () => {
  const paid = step([at('sent')], 'paid');
  expect(writesFor(paid, step([at('late')], 'x'))).toBe(false);
  expect(writesFor(paid, step([at('paid')], 'x', 'step'))).toBe(true);
  expect(writesFor(paid, step([], 'x', 'other'))).toBe(false);
  expect(writesFor(paid, step([], 'x'))).toBe(true);
  // It is woken by any change, and nothing it looks at was written.
  const watching = step([left('over')], 'x');
  expect([writesFor(paid, watching), movesFor(paid, watching)]).toEqual([true, false]);
  expect(movesFor(paid, step([at('paid')], 'x'))).toBe(true);
  expect(movesFor(paid, step([], 'x'))).toBe(true);
});
