// The pages of a document as a PDF, with the letters it is written in.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { layout } from './layout.ts';
import { type Page, type Paper, SHEET } from './paper.ts';
import type { Measure } from './words.ts';

const FONTS = ['regular', 'semibold'].map((name) =>
  readFileSync(join(import.meta.dirname, 'fonts', `inter-${name}.ttf`)),
);
const empty = () => {
  const doc = new PDFDocument({ autoFirstPage: false, margin: 0 });
  FONTS.forEach((font, i) => doc.registerFont(['plain', 'bold'][i]!, font));
  return doc;
};
let ruler: PDFKit.PDFDocument | undefined;
const measure: Measure = (text, size, bold) =>
  (ruler ??= empty())
    .font(bold ? 'bold' : 'plain')
    .fontSize(size)
    .widthOfString(text);

/** The pages, as a screen draws them and as the PDF holds them. */
export const pagesOf = (paper: Paper): Page[] => layout(tidy(paper), measure);

/** The letters these words need and that no font here has. */
export function unwritten(paper: Paper): string[] {
  const doc = (ruler ??= empty()).font('plain') as unknown as {
    _font: { font: { hasGlyphForCodePoint(code: number): boolean } };
  };
  const { font } = doc._font;
  const words = JSON.stringify({ ...tidy(paper), from: paper.from.name }, (_, v) => v as unknown);
  return [...new Set(words)].filter(
    (c) => /[^\s\p{C}]/u.test(c) && !font.hasGlyphForCodePoint(c.codePointAt(0)!),
  );
}

export async function pdfOf(paper: Paper): Promise<Uint8Array> {
  const pages = pagesOf(paper);
  const doc = empty();
  doc.info.Title = [paper.title, paper.number].filter(Boolean).join(' ');
  doc.info.Author = paper.from.name;
  const pieces: Uint8Array[] = [];
  const done = new Promise<void>((ok, fail) => {
    doc.on('data', (piece: Uint8Array) => pieces.push(piece));
    doc.on('end', ok);
    doc.on('error', fail);
  });
  for (const page of pages) {
    doc.addPage({ size: [SHEET.width, SHEET.height], margin: 0 });
    for (const m of page) {
      if (m.is === 'text') {
        doc.font(m.bold ? 'bold' : 'plain').fontSize(m.size);
        const back = { start: 0, middle: 0.5, end: 1 }[m.from] * doc.widthOfString(m.text);
        doc
          .fillColor(m.color)
          .text(m.text, m.x - back, m.y, { lineBreak: false, baseline: 'alphabetic' });
      } else if (m.is === 'rule') doc.rect(m.x, m.y, m.width, 0.6).fill(m.color);
      else if (m.is === 'box') doc.rect(m.x, m.y, m.width, m.height).fill(m.color);
      else if (paper.from.logo)
        doc.image(Buffer.from(paper.from.logo.bytes), m.x, m.y, {
          width: m.width,
          height: m.height,
        });
    }
  }
  doc.end();
  await done;
  return Buffer.concat(pieces);
}

/** Spaces that a font may not have are spaces; what cannot be seen is not written. */
function tidy(paper: Paper): Paper {
  const clean = (v: unknown): unknown =>
    typeof v === 'string'
      ? v
          .replace(/[\u202f\u2009]/g, '\u00a0')
          .replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? c : c === '\t' ? ' ' : ''))
      : Array.isArray(v)
        ? v.map(clean)
        : v && typeof v === 'object' && !(v instanceof Uint8Array)
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]))
          : v;
  return clean(paper) as Paper;
}
