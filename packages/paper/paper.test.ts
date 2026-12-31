import { deflateSync } from 'node:zlib';
import { extractText, getDocumentProxy } from 'unpdf';
import { describe, expect, it } from 'vitest';
import { type Paper, pagesOf, pdfOf, picture, SHEET, unwritten } from './index.ts';

const paper: Paper = {
  lang: 'fr',
  color: '#0c5f73',
  from: { name: 'Atelier Été' },
  title: 'Devis',
  number: 'D-2026-0004',
  to: { label: 'Pour', name: 'Zoé Lefèvre', lines: ['zoe@example.org'] },
  beside: [{ label: 'Date', value: '4 mars 2026' }],
  subject: 'Une table',
  parts: [
    { kind: 'facts', facts: [{ label: 'Lieu', value: 'Nantes' }] },
    { kind: 'text', label: 'Notes', text: '# Pose\n\n- **une** chose\n- une autre' },
  ],
  totals: [
    { label: 'Total', value: '1 234,50 €' },
    { label: 'À payer', value: '1 481,40 €', strong: true },
  ],
  end: 'Merci.',
  sign: 'Bon pour accord',
  foot: 'Atelier Été, 12 rue des Lilas',
};
const long = (n: number): Paper => ({
  ...paper,
  parts: [
    {
      kind: 'table',
      label: 'Lignes',
      head: [{ text: 'Désignation' }, { text: 'Prix', right: true }],
      rows: Array.from({ length: n }, (_, i) => [
        `Ligne ${i + 1}${i % 7 ? '' : ' d’un nom si long qu’il passe sur deux lignes, '.repeat(3)}`,
        `${i},00 €`,
      ]),
    },
  ],
});
const words = (page: ReturnType<typeof pagesOf>[number]) =>
  page.flatMap((m) => (m.is === 'text' ? [m] : []));

describe('a document', () => {
  it('its words are read back, accents and the euro too', async () => {
    const read = await getDocumentProxy(Uint8Array.from(await pdfOf(paper)));
    const text = (await extractText(read, { mergePages: true })).text.replace(/\s+/g, ' ');
    for (const said of [
      'Atelier Été',
      'D-2026-0004',
      'Zoé Lefèvre',
      '1 481,40 €',
      'Bon pour accord',
      'Pose',
    ])
      expect(text).toContain(said);
    expect(text).not.toContain('**');
  });

  it('sixty lines: named again on each page, none cut, none over the foot, all there', () => {
    const pages = pagesOf(long(60));
    expect(pages.length).toBeGreaterThan(1);
    const seen = pages.map(words);
    for (const [i, page] of seen.entries()) {
      expect(page.some((m) => m.text === `${i + 1} / ${pages.length}`)).toBe(true);
      const foot = page.find((m) => m.text.startsWith('Atelier Été, 12'))!;
      const others = page.filter((m) => m.y < foot.y);
      expect(Math.max(...others.map((m) => m.y))).toBeLessThan(foot.y - 8);
      for (const m of page) expect(m.x).toBeLessThanOrEqual(SHEET.width - 50);
      if (page.some((m) => /^Ligne \d/.test(m.text)))
        expect(page.filter((m) => m.text === 'Désignation')).toHaveLength(1);
    }
    const all = seen.flat().flatMap((m) => /^Ligne (\d+)/.exec(m.text)?.[1] ?? []);
    expect(all).toEqual(Array.from({ length: 60 }, (_, i) => String(i + 1)));
    // The amount of a line stands beside its name, on the same page.
    for (const page of seen)
      for (const m of page.filter((x) => /^Ligne \d/.test(x.text))) {
        const n = Number(/\d+/.exec(m.text)![0]) - 1;
        expect(page.some((x) => x.text === `${n},00 €` && Math.abs(x.y - m.y) < 0.1)).toBe(true);
      }
    expect(words(pages.at(-1)!).some((m) => m.text === 'À payer')).toBe(true);
  });

  it('a word, a cell and a text longer than a page still end', () => {
    const wide = 'x'.repeat(4000);
    const many = { kind: 'text', text: 'Une phrase. '.repeat(2000) } as const;
    const table = { kind: 'table', head: [{ text: 'A' }], rows: [[wide], ['b']] } as const;
    const pages = pagesOf({
      ...paper,
      subject: wide.slice(0, 300),
      parts: [many, { ...table, head: [...table.head], rows: table.rows.map((r) => [...r]) }],
    });
    expect(pages.length).toBeLessThan(20);
    for (const page of pages)
      for (const m of words(page)) expect(m.y).toBeLessThanOrEqual(SHEET.height);
  });

  it('says the letters it cannot write', () => {
    expect(unwritten(paper)).toEqual([]);
    expect(unwritten({ ...paper, title: 'Devis 中' })).toEqual(['中']);
  });

  it('knows a picture from what is not one, and puts it at the head', async () => {
    expect(picture(new TextEncoder().encode('<svg/>'))).toBeUndefined();
    const logo = picture(png(40, 20))!;
    expect(logo).toMatchObject({ width: 40, height: 20 });
    const with_ = { ...paper, from: { ...paper.from, logo } };
    expect(pagesOf(with_)[0]!.filter((m) => m.is === 'logo')).toHaveLength(1);
    expect((await pdfOf(with_)).length).toBeGreaterThan(1000);
  });
});

/** A plain picture, written by hand. */
function png(width: number, height: number): Uint8Array {
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const piece = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 120)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    piece('IHDR', head),
    piece('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))),
    piece('IEND', Buffer.alloc(0)),
  ]);
}
