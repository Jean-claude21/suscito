import { KeteError } from '@kete/core';
import { expect, test } from 'vitest';
import { ASKS, filesOf, pieceSchema, readPiece, settle, SHOWS } from './index.ts';

const FILE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const money = (amount: string, currency = 'EUR') => ({ amount, currency });
const refused = (what: () => unknown) => {
  try {
    what();
  } catch (error) {
    return error instanceof KeteError ? JSON.stringify(error.details) : String(error);
  }
  return 'accepted';
};
const table = (more: object = {}) => ({
  kind: 'table',
  columns: [
    { key: 'what', label: 'What' },
    { key: 'n', label: 'Number', kind: 'number', editable: true },
    { key: 'price', label: 'Price', kind: 'money' },
    {
      key: 'sum',
      label: 'Sum',
      kind: 'money',
      calc: { do: 'multiply', of: ['n', 'price'] },
      total: true,
    },
  ],
  rows: [
    { what: 'Oak', n: 2, price: 10.5 },
    { what: 'Pine', n: 1, price: '3' },
  ],
  ...more,
});

test('1. reads each kind, as an agent writes it', () => {
  const all = [
    { kind: 'form', fields: [{ kind: 'text', key: 'who', label: 'Who' }], values: { who: 'Ada' } },
    { kind: 'choices', options: [{ label: 'A' }, { label: 'B', detail: 'b' }] },
    table(),
    { kind: 'steps', steps: [{ label: 'One' }, { label: 'Two', state: 'done' }] },
    { kind: 'slots', slots: [{ from: '2027-01-05T10:00', to: '2027-01-05T11:00' }] },
    { kind: 'text', text: 'Hello' },
    { kind: 'chart', labels: ['a', 'b'], series: [{ name: 's', values: [1, null] }] },
    { kind: 'picture', file: FILE, marks: [{ x: 10, y: 20, text: 'here' }] },
    {
      kind: 'points',
      points: [
        { label: 'Paul waits', about: { kind: 'case', id: FILE }, offers: ['Write to him'] },
      ],
    },
  ];
  for (const one of all) {
    const kinds = [...ASKS, ...SHOWS];
    expect(readPiece(one, kinds).kind).toBe(one.kind);
    expect(readPiece(JSON.stringify(one), kinds).kind).toBe(one.kind);
  }
  // What it is told names them all, and stays short: it is read at each start.
  const told = JSON.stringify(pieceSchema(ASKS));
  for (const kind of ASKS) expect(told).toContain(`- ${kind}`);
  expect(told.length).toBeLessThan(3000);
});

test('2. refuses what is wrong, and says what', () => {
  const wrong: [unknown, RegExp][] = [
    ['{', /not JSON/],
    [null, /one of/],
    [{ kind: 'page', html: '<b>' }, /one of: form/],
    [{ kind: 'chart', labels: ['a'], series: [] }, /one of: form/],
    [{ kind: 'form', fields: [] }, /fields/],
    [
      {
        kind: 'form',
        fields: [
          { kind: 'text', key: 'a', label: 'A' },
          { kind: 'text', key: 'a', label: 'B' },
        ],
      },
      /duplicate/,
    ],
    [
      {
        kind: 'form',
        fields: [{ kind: 'number', key: 'a', label: 'A' }],
        values: { a: 'x', b: 1 },
      },
      /values.a.*values.b/,
    ],
    [{ kind: 'choices', options: [{ label: 'A' }, { label: 'A' }] }, /same label/],
    [{ kind: 'choices', options: [{ label: 'A' }, { label: 'B' }], picked: ['C'] }, /picked/],
    [table({ rows: [{ what: 'Oak', n: 'two' }] }), /rows.0.n/],
    [table({ rows: [{ size: 1 }] }), /no such column/],
    [table({ rows: [{ price: money('3', 'USD') }] }), /rows.0.price/],
    [
      table({
        columns: [
          { key: 'a', label: 'A', kind: 'number', calc: { do: 'add', of: ['b', 1] } },
          { key: 'b', label: 'B', kind: 'number' },
        ],
        rows: [],
      }),
      /before this one/,
    ],
    [{ kind: 'slots', slots: [{ from: '2027-02-30T10:00' }] }, /real day/],
    [{ kind: 'picture', file: 'photo.png' }, /file/],
    [{ kind: 'points', points: [] }, /one of: form/],
    [{ kind: 'picture', file: FILE, marks: [{ x: 120, y: 0, text: 'a' }] }, /marks/],
  ];
  for (const [raw, why] of wrong) expect(refused(() => readPiece(raw, ASKS))).toMatch(why);
});

test('4 and 5. a table corrected: exact totals, and what changed', () => {
  const piece = readPiece(table({ add: true, remove: true }), ASKS);
  // What the agent would have counted by itself is never kept.
  const lied = readPiece(table({ rows: [{ n: 2, price: 10, sum: 999 }] }), ASKS);
  expect(settle(lied, [{ row: 0, values: { n: 2, price: 10 } }]).value).toMatchObject({
    totals: { sum: money('20.00') },
  });
  const { value, changed } = settle(piece, [
    { row: 0, values: { what: 'Oak', n: 3, price: money('10.50') } },
    { row: null, values: { what: 'Ash', n: 2, price: 0.1 } },
  ]);
  expect(value).toEqual({
    rows: [
      { what: 'Oak', n: 3, price: money('10.50'), sum: money('31.50') },
      { what: 'Ash', n: 2, price: money('0.10'), sum: money('0.20') },
    ],
    totals: { sum: money('31.70') },
  });
  expect(changed).toEqual(['line 1, Number: 2 → 3', 'line 2 added', 'line 2 removed']);
});

test('3. refuses an answer the piece does not allow', () => {
  const piece = readPiece(table(), ASKS);
  const oak = { row: 0, values: { what: 'Oak', n: 2, price: 10.5 } };
  const pine = { row: 1, values: { what: 'Pine', n: 1, price: 3 } };
  expect(settle(piece, [oak, pine]).changed).toEqual([]);
  expect(refused(() => settle(piece, [oak]))).toMatch(/removed/);
  expect(refused(() => settle(piece, [oak, oak, pine]))).toMatch(/no such line/);
  expect(refused(() => settle(piece, [oak, pine, { row: null, values: {} }]))).toMatch(/added/);
  const cheap = { row: 0, values: { ...oak.values, price: 1 } };
  expect(refused(() => settle(piece, [cheap, pine]))).toMatch(/not to be changed/);

  const one = readPiece({ kind: 'choices', options: [{ label: 'A' }, { label: 'B' }] }, ASKS);
  expect(settle(one, ['B']).value).toEqual(['B']);
  for (const bad of [[], ['C'], ['A', 'B'], 'A'])
    expect(refused(() => settle(one, bad))).not.toBe('accepted');

  const form = readPiece(
    {
      kind: 'form',
      fields: [
        { kind: 'text', key: 'who', label: 'Who', required: true },
        { kind: 'number', key: 'n', label: 'Number' },
      ],
      values: { who: 'Ada', n: 3 },
    },
    ASKS,
  );
  expect(refused(() => settle(form, { n: 3 }))).toMatch(/required/);
  expect(settle(form, { who: 'Bob' })).toEqual({
    value: { who: 'Bob' },
    changed: ['Who', 'Number'],
  });

  const slots = readPiece({ kind: 'slots', slots: [{ from: '2027-01-05' }] }, ASKS);
  expect(refused(() => settle(slots, '2027-01-06'))).toMatch(/proposed/);
  const chart = readPiece(
    { kind: 'chart', labels: ['a'], series: [{ name: 's', values: [1] }] },
    SHOWS,
  );
  expect(refused(() => settle(chart, []))).toMatch(/looked at/);
});

test('5. says what changed in steps, a text and marks', () => {
  const steps = readPiece(
    { kind: 'steps', steps: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] },
    ASKS,
  );
  expect(settle(steps, ['A', 'B', 'C']).changed).toEqual([]);
  expect(settle(steps, ['C', 'A', 'D']).changed).toEqual([
    'added: D',
    'removed: B',
    'order changed',
  ]);
  const text = readPiece({ kind: 'text', text: 'Hello' }, ASKS);
  expect(settle(text, ' Hello ').changed).toEqual([]);
  expect(settle(text, 'Hi')).toEqual({ value: 'Hi', changed: ['text corrected'] });
  const picture = readPiece({ kind: 'picture', file: FILE }, ASKS);
  expect(settle(picture, [{ text: 'cut', y: 2, x: 1 }]).changed).toEqual(['marks']);
  expect(filesOf(picture)).toEqual([{ id: FILE, pictures: true }]);
});
