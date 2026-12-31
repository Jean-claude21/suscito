import type { Field } from '@kete/base';
import { afterAll, expect, it, vi } from 'vitest';
import { linesMoved } from './lines.ts';

vi.stubGlobal('document', { documentElement: { lang: 'fr' } });
afterAll(() => void vi.unstubAllGlobals());

it('says which lines came and left, not how many there are', () => {
  const field = {
    kind: 'lines',
    columns: [
      { kind: 'text', key: 'what', label: 'What' },
      { kind: 'number', key: 'n', label: 'Quantity' },
      { kind: 'link', key: 'of', label: 'Article' },
      { kind: 'number', key: 'all', label: 'All', calc: {} },
    ],
  } as unknown as Field;
  const line = (what: string, n: number, all = 0) => ({ what, n, of: 'x', all });
  const was = [line('Chair', 6, 1), line('Desk', 1), line('Desk', 1)];
  expect(
    linesMoved(field, was, [line('Chair', 6, 2), line('Desk', 1), line('Fitting', 2)]),
  ).toEqual([
    { how: 'out', text: 'Desk · Quantity 1' },
    { how: 'in', text: 'Fitting · Quantity 2' },
  ]);
});
