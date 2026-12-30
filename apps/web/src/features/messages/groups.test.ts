import { expect, test } from 'vitest';
import { apart } from './groups.ts';

test('what moves is in one group only: where it was read last', () => {
  const [a, b] = [{ id: 'a' }, { id: 'b' }];
  const seen = (busy: number, read: number) =>
    apart({ read: { list: [a], at: read }, busy: { list: [a, b], at: busy } });
  expect(seen(1, 2)).toEqual({ read: [a], busy: [b] });
  expect(seen(2, 1)).toEqual({ read: [], busy: [a, b] });
  expect(seen(1, 1)).toEqual({ read: [a], busy: [b] });
});
