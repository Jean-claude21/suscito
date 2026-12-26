import { strFromU8, unzipSync } from 'fflate';
import { asText, SHEET, WORD } from './kind.ts';

/** One part unzipped is never larger: a small file can otherwise fill the memory. */
const PART = 30 * 2 ** 20;
const PAGES = 300;

const words = (xml: string) =>
  xml
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

const parts = (bytes: Uint8Array, wanted: RegExp) =>
  Object.fromEntries(
    Object.entries(
      unzipSync(bytes, { filter: (f) => wanted.test(f.name) && f.originalSize <= PART }),
    ).map(([name, data]) => [name, strFromU8(data)]),
  );

function wordText(bytes: Uint8Array): string {
  const xml = parts(bytes, /^word\/document\.xml$/)['word/document.xml'] ?? '';
  return words(
    xml
      .replace(/<w:tab\b[^>]*\/>/g, '\t')
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      // The cells of a line stay on it.
      .replace(/<\/w:p>\s*<\/w:tc>/g, '\t')
      .replace(/<\/w:(p|tr)>/g, '\n'),
  );
}

function sheetText(bytes: Uint8Array): string {
  const all = parts(bytes, /^xl\/(workbook|sharedStrings|worksheets\/sheet\d+)\.xml$/);
  const shared = [...(all['xl/sharedStrings.xml'] ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => words(m[1]!),
  );
  const names = [...(all['xl/workbook.xml'] ?? '').matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)];
  const sheets = Object.keys(all)
    .filter((k) => k.includes('/sheet'))
    .sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));
  return sheets
    .map((key, i) => {
      const rows = [...all[key]!.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
        const cells: string[] = [];
        for (const [, look = '', inside = ''] of row[1]!.matchAll(
          /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
        )) {
          const letters = /\br="([A-Z]+)/.exec(look)?.[1] ?? '';
          const at = [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
          const value = words(/<v>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? '');
          const text = /\bt="s"/.test(look)
            ? (shared[Number(value)] ?? '')
            : /\bt="inlineStr"/.test(look)
              ? words(inside)
              : value;
          if (at >= 0 && at < 500) cells[at] = text;
          else cells.push(text);
        }
        return Array.from(cells, (c) => c ?? '').join('\t');
      });
      return `# ${words(names[i]?.[1] ?? `Sheet ${i + 1}`)}\n${rows.join('\n')}`;
    })
    .join('\n\n');
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  // Loaded only when a PDF comes: it is by far the heaviest part.
  const { getDocumentProxy, extractText } = await import('unpdf');
  // The reader takes the bytes it is given: it gets its own.
  const pdf = await getDocumentProxy(Uint8Array.from(bytes));
  if (pdf.numPages > PAGES) return '';
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((page, i) => `[page ${i + 1}]\n${page}`).join('\n\n');
}

/** The words a file holds; null when it holds none that can be read, as a photo or a scan. */
export async function textOf(type: string, bytes: Uint8Array): Promise<string | null> {
  try {
    const text =
      type === 'application/pdf'
        ? await pdfText(bytes)
        : type === WORD
          ? wordText(bytes)
          : type === SHEET
            ? sheetText(bytes)
            : /^text\/|json$/.test(type)
              ? asText(bytes)
              : null;
    const said = text?.replace(/\n{3,}/g, '\n\n').trim();
    return said && said.replace(/\[page \d+\]/g, '').trim() ? said : null;
  } catch {
    // Damaged, or locked by a password.
    return null;
  }
}
