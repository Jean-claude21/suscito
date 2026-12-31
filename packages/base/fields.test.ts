import { describe, expect, it } from 'vitest';
import { applyValues, asJsonSchema, exactAmount, Field, ModelFields, toCsv } from './index.ts';
import { derived } from './form.ts';
import { readValue } from './values.ts';
import type { Entry } from './index.ts';

const f = (raw: Record<string, unknown>) => Field.parse({ key: 'x', label: 'X', ...raw });

describe('values', () => {
  it.each([
    [{ kind: 'text' }, '  Aubry ', 'Aubry'],
    [{ kind: 'text' }, 'two\nlines', undefined],
    [{ kind: 'text', long: true }, 'two\r\nlines', 'two\nlines'],
    [{ kind: 'text', format: 'email' }, 'A.Aubry@Example.org', 'a.aubry@example.org'],
    [{ kind: 'text', format: 'email' }, 'aubry', undefined],
    [{ kind: 'text', format: 'url' }, 'javascript:alert(1)', undefined],
    [{ kind: 'number', min: 0 }, -1, undefined],
    [{ kind: 'number' }, '12', undefined],
    [{ kind: 'number' }, Number.NaN, undefined],
    [{ kind: 'money' }, '1250,5', { amount: '1250.50', currency: 'EUR' }],
    [{ kind: 'money' }, { amount: 0.1, currency: 'XOF' }, { amount: '0.10', currency: 'XOF' }],
    [{ kind: 'money' }, '12.345', undefined],
    [{ kind: 'date' }, '2028-02-29', '2028-02-29'],
    [{ kind: 'date' }, '2027-02-29', undefined],
    [{ kind: 'date', time: true }, '2027-01-05', '2027-01-05T00:00'],
    [{ kind: 'date', time: true }, '2027-01-05T24:00', undefined],
    [{ kind: 'choice', options: ['a', 'b'] }, 'c', undefined],
    [{ kind: 'choice', options: ['a', 'b'], multiple: true }, ['b', 'b'], ['b']],
    [{ kind: 'checkbox' }, false, false],
    [{ kind: 'link', model: crypto.randomUUID() }, 'not-an-id', undefined],
  ])('%j reads %j', (field, raw, kept) => {
    expect(readValue(f(field), raw)).toEqual(kept);
  });

  it('never rounds an amount', () => {
    expect(exactAmount('0012.3')).toBe('12.30');
    expect(exactAmount(1e21)).toBeUndefined();
    expect(exactAmount('-5')).toBe('-5.00');
  });

  it('reports every problem at once, with what is expected', () => {
    const fields = ModelFields.parse([
      { kind: 'text', key: 'title', label: 'Name' },
      { kind: 'number', key: 'size', label: 'Size', min: 1 },
    ]);
    const { problems } = applyValues(fields, {}, { size: 0, other: 1 }, true);
    expect(problems.map((p) => [p.code, p.key])).toEqual([
      ['bad_value', 'size'],
      ['unknown_field', 'other'],
      ['required', 'title'],
    ]);
    expect(problems[0]!.expected).toContain('at least 1');
  });

  it('needs a short title and unique keys', () => {
    expect(ModelFields.safeParse([{ kind: 'number', key: 'a', label: 'A' }]).success).toBe(false);
    const title = { kind: 'text', key: 'title', label: 'Name' };
    expect(ModelFields.safeParse([title, title]).success).toBe(false);
  });

  it('describes the fields to an agent', () => {
    const schema = asJsonSchema([f({ kind: 'choice', options: ['a', 'b'], required: true })]);
    expect(schema).toMatchObject({ required: ['x'], properties: { x: { enum: ['a', 'b'] } } });
  });
});

describe('csv', () => {
  const fields = ModelFields.parse([
    { kind: 'text', key: 'title', label: 'Name' },
    { kind: 'text', key: 'phone', label: 'Phone' },
    { kind: 'money', key: 'price', label: 'Price' },
  ]);
  const row = (values: Entry['values']) => ({ values }) as Entry;
  it('defuses formulas and keeps phones and amounts', () => {
    const csv = toCsv(
      fields,
      [
        row({
          title: '=HYPERLINK("x")',
          phone: '+33 6 12 34 56 78',
          price: { amount: '-5.00', currency: 'EUR' },
        }),
        row({ title: '-2+cmd|x', phone: '@SUM(A1)' }),
      ],
      new Map(),
    );
    const lines = csv.slice(1).split('\r\n');
    expect(lines[1]).toBe(`"'=HYPERLINK(""x"")",+33 6 12 34 56 78,-5.00`);
    expect(lines[2]).toBe(`'-2+cmd|x,'@SUM(A1),`);
  });
});

describe('a number that is worked out', () => {
  const left = (more: object) =>
    ModelFields.parse([
      { key: 'title', label: 'Name', kind: 'text' },
      { key: 'min', label: 'Least', kind: 'number' },
      { key: 'free', label: 'Free', kind: 'number' },
      {
        key: 'missing',
        label: 'Missing',
        kind: 'number',
        calc: { do: 'subtract', of: ['min', 'free'] },
        ...more,
      },
    ]);
  it.each([
    [{ min: 0 }, 40, 0],
    [{ min: 0 }, 5, 15],
    [{ min: 0, max: 10 }, 5, 10],
    [{}, 40, -20],
  ])('stays within what its field allows: %j, %j free', (more, free, missing) => {
    expect(derived(left(more), { min: 20, free })['missing']).toBe(missing);
  });
});
