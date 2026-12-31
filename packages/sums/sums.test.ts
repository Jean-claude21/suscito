import { expect, test } from 'vitest';
import { type Column, grouped, worked } from './index.ts';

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

test('groups lines by a column, and comes to a whole without losing a cent', () => {
  const made: Column[] = [
    { key: 'rate', kind: 'number' },
    { key: 'net', kind: 'money' },
  ];
  const take = [
    { as: 'rate', from: 'r' },
    { as: 'net', from: 'x', whole: 'all' },
  ];
  const line = (r: number | undefined, x: string) => ({
    ...(r !== undefined && { r }),
    x: money(x),
  });
  const lines = [line(20, '10.00'), line(5, '10.00'), line(undefined, '5.00'), line(20, '5.00')];
  const by = (all?: string) =>
    grouped(made, 'rate', take, lines, all === undefined ? {} : { all: money(all) });
  // In the order they come; a line that says no rate is a line of its own.
  expect(by()).toEqual([
    { rate: 20, net: money('15.00') },
    { rate: 5, net: money('10.00') },
    { net: money('5.00') },
  ]);
  expect(by('30.00')).toEqual(by());
  for (const all of ['10.00', '0.01', '99.99', '-10.00', '0.00', '100000000000000000.01']) {
    const cents = by(all).map((l) => BigInt((l.net as { amount: string }).amount.replace('.', '')));
    expect(cents.reduce((a, b) => a + b, 0n)).toBe(BigInt(all.replace('.', '')));
  }
  expect(by('10.00').map((l) => (l.net as { amount: string }).amount)).toEqual([
    '5.00',
    '3.33',
    '1.67',
  ]);
  // Lines that cancel out have no proportions: they stay as they are.
  const none = grouped(made, 'rate', take, [line(20, '5.00'), line(5, '-5.00')], {
    all: money('9.00'),
  });
  expect(none.map((l) => l.net)).toEqual([money('5.00'), money('-5.00')]);
  expect(grouped(made, 'rate', take, [], {})).toEqual([]);
});
