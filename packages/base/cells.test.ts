import { describe, expect, it } from 'vitest';
import { type Names, readCell, writeCell, writtenIn } from './cells.ts';
import { ModelFields } from './fields.ts';
import type { FieldInput } from './index.ts';
import { decoded, readSheet } from './sheet.ts';

const field = (f: object) =>
  ModelFields.parse([
    { kind: 'text', key: 'title', label: 'Name' },
    { key: 'x', label: 'X', ...f } as FieldInput,
  ])[1]!;
const names: Names = {
  links: new Map([
    [
      '7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c11',
      new Map([
        ['maison du chene', ['7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c12']],
        ['dupont, pere et fils', ['7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c13']],
        ['twin', ['a', 'b']],
      ]),
    ],
  ]),
  who: new Map([['ada', ['7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c14']]]),
};
const read = (f: object, text: string, lang: 'fr' | 'en' = 'fr', others: string[] = []) => {
  const one = field(f);
  const got = readCell(one, text, writtenIn(one, [text, ...others], lang, 'dmy'), names);
  return 'wrong' in got ? got.wrong : got.value;
};

describe('a table', () => {
  it('is read whatever cuts it, quotes and lines inside included', () => {
    const wanted = {
      head: ['Nom', 'Prix'],
      rows: [
        ['Table; "ronde"', '12,5'],
        ['A\nB', '3'],
      ],
    };
    expect(readSheet('Nom;Prix\r\n"Table; ""ronde""";12,5\r\n\r\n"A\nB";3\r\n')).toMatchObject({
      ...wanted,
      lines: [2, 4],
    });
    expect(readSheet('Nom\tPrix\nTable; "ronde"\t12,5\n"A\nB"\t3')).toMatchObject(wanted);
    expect(readSheet('Nom,Prix\n"Table; ""ronde""","12,5"\n"A\nB",3')).toMatchObject(wanted);
  });
  it('is read in the letters it was written with', () => {
    const old = Uint8Array.from('Éloïse', (c) => c.charCodeAt(0));
    expect(decoded(old)).toBe('Éloïse');
    expect(decoded(new TextEncoder().encode('Éloïse €'))).toBe('Éloïse €');
    expect(readSheet(decoded(new TextEncoder().encode('\uFEFFNom;A\nx;1')))!.head[0]).toBe('Nom');
  });
});

describe('a cell', () => {
  it('numbers and amounts, as each language writes them', () => {
    const number = { kind: 'number' };
    expect(read(number, '1 234,5')).toBe(1234.5);
    expect(read(number, '1\u202f234')).toBe(1234);
    expect(read(number, '1,234.5', 'en')).toBe(1234.5);
    expect(read(number, '1.234,5', 'en')).toBe(1234.5);
    expect(read(number, '1,234', 'en')).toBe(1234);
    expect(read(number, '1,234', 'fr')).toBe(1.234);
    expect(read(number, '1,234', 'fr', ['1,234.50'])).toBe(1234);
    expect(read(number, '(12)')).toBe(-12);
    expect(read(number, 'douze')).toBe('unreadable');
    expect(read({ kind: 'number', unit: 'kg' }, '12,5 kg')).toBe(12.5);
    const money = { kind: 'money', currency: 'EUR' };
    expect(read(money, '1 234,50 €')).toEqual({ amount: '1234.50', currency: 'EUR' });
    expect(read(money, '$1,234.5', 'en')).toEqual({ amount: '1234.50', currency: 'USD' });
    expect(read(money, '-12')).toEqual({ amount: '-12.00', currency: 'EUR' });
    expect(read(money, 'offert')).toBe('unreadable');
  });
  it('days, and which way round by the rest of the column', () => {
    const day = { kind: 'date' };
    for (const text of ['2026-03-04', '04/03/2026', '4.3.26', '4 mars 2026', 'March 4, 2026'])
      expect(read(day, text), text).toBe('2026-03-04');
    expect(read(day, '03/04/2026', 'fr', ['03/25/2026'])).toBe('2026-03-04');
    expect(read(day, '31/02/2026')).toBe('unreadable');
    const one = field(day);
    expect(writtenIn(one, ['03/04/2026'], 'fr', 'dmy')).toEqual({ days: 'dmy', unsure: true });
    expect(writtenIn(one, ['04/04/2026'], 'fr', 'dmy').unsure).toBeUndefined();
    expect(read({ kind: 'date', time: true }, '04/03/2026 9:05')).toBe('2026-03-04T09:05');
    expect(read({ kind: 'date', time: true }, '3/14/2026 2:30 PM', 'en')).toBe('2026-03-14T14:30');
  });
  it('steps, yes and no, people and linked records', () => {
    const step = { kind: 'choice', options: ['À prévoir', 'Terminé'] };
    expect(read(step, 'a prevoir')).toBe('À prévoir');
    expect(read(step, 'Perdu')).toBe('not_an_option');
    expect(read({ ...step, multiple: true }, 'terminé, à prévoir')).toEqual([
      'Terminé',
      'À prévoir',
    ]);
    expect(['Oui', 'no', 'VRAI', 'peut-être'].map((x) => read({ kind: 'checkbox' }, x))).toEqual([
      true,
      false,
      true,
      'unreadable',
    ]);
    expect(read({ kind: 'who' }, 'Ada')).toBe('7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c14');
    expect(read({ kind: 'who' }, 'Zoé')).toBe('nobody');
    const link = { kind: 'link', model: '7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c11' };
    expect(read(link, 'Maison du Chêne')).toBe('7b2b2f0a-6f0e-4c1a-9d55-0a8d5a7b1c12');
    expect(read(link, 'Twin')).toBe('several');
    expect(read(link, 'Inconnue')).toBe('no_such_record');
    // A comma in a name is not two names.
    expect(read({ ...link, multiple: true }, 'Dupont, père et fils')).toHaveLength(1);
  });
  it('once written, reads the same', () => {
    for (const lang of ['fr', 'en'] as const)
      for (const [f, value] of [
        [{ kind: 'number' }, 1234.567],
        [
          { kind: 'money', currency: 'EUR' },
          { amount: '1234.50', currency: 'EUR' },
        ],
        [
          { kind: 'money', currency: 'EUR' },
          { amount: '-3.00', currency: 'USD' },
        ],
        [{ kind: 'date' }, '2026-03-04'],
        [{ kind: 'date', time: true }, '2026-03-04T09:05'],
        [{ kind: 'checkbox' }, false],
        [{ kind: 'choice', options: ['a', 'b'], multiple: true }, ['b', 'a']],
      ] as const)
        expect(read(f, writeCell(field(f), value as never, lang, new Map()), lang)).toEqual(value);
  });
});
