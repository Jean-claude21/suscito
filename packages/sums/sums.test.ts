import { expect, test } from 'vitest';
import { type Column, worked } from './index.ts';

const money = (amount: string) => ({ amount, currency: 'EUR' });
const columns: Column[] = [
  { key: 'n', kind: 'number' },
  { key: 'price', kind: 'money' },
  { key: 'sum', kind: 'money', calc: { do: 'multiply', of: ['n', 'price'] }, total: true },
  { key: 'tax', kind: 'money', calc: { do: 'multiply', of: ['sum', 0.2] }, total: true },
];

test('calculates a column from those before it, and adds up', () => {
  const { lines, totals } = worked(columns, [
    { n: 3, price: money('19.99') },
    { n: 1.5, price: money('10.01') },
  ]);
  expect(lines.map((l) => [l.sum, l.tax])).toEqual([
    [money('59.97'), money('11.99')],
    [money('15.02'), money('3.00')],
  ]);
  expect(totals).toEqual({ sum: money('74.99'), tax: money('14.99') });
});

test('is exact where floats are not', () => {
  const add: Column[] = [
    { key: 'a', kind: 'number' },
    { key: 'b', kind: 'number', calc: { do: 'add', of: ['a', 0.2] }, total: true },
  ];
  expect(worked(add, [{ a: 0.1 }]).lines[0]!.b).toBe(0.3);
  const many = Array.from({ length: 1000 }, () => ({ n: 1, price: money('0.10') }));
  expect(worked(columns, many).totals.sum).toEqual(money('100.00'));
  const large = { n: 1, price: money('9007199254740993.01') };
  expect(worked(columns, [large]).totals.sum).toEqual(money('9007199254740993.01'));
  expect(worked(add, [{ a: 1e-7 }]).lines[0]!.b).toBe(0.2);
});

test('rounds half away from zero, on both sides', () => {
  const half: Column[] = [{ key: 'x', kind: 'money', calc: { do: 'multiply', of: ['n', 0.005] } }];
  expect(worked(half, [{ n: 1 }, { n: -1 }]).lines.map((l) => l.x)).toEqual([
    money('0.01'),
    money('-0.01'),
  ]);
  const less: Column[] = [{ key: 'x', kind: 'number', calc: { do: 'subtract', of: [1, 'n', 2] } }];
  expect(worked(less, [{ n: 3 }]).lines[0]!.x).toBe(-4);
});

test('makes nothing up: an empty cell has no result, an empty table a total of nothing', () => {
  const { lines, totals } = worked(columns, [{ n: 2 }, { n: 1, price: money('5.00') }]);
  expect(lines[0]).toEqual({ n: 2 });
  expect(totals.sum).toEqual(money('5.00'));
  expect(worked(columns, []).totals.sum).toEqual(money('0.00'));
  // What was given for a calculated cell is never believed.
  expect(worked(columns, [{ n: 1, price: money('5.00'), sum: money('9.00') }]).totals.sum).toEqual(
    money('5.00'),
  );
});
