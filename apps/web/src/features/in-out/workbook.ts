// The first sheet of a workbook, with what a browser knows how to do: it leaves the computer nowhere.
import { decoded, readSheet, type Sheet, SHEET, sheetOf } from '@kete/base/sheet';

/** The files inside a zip, each opened when it is asked for. */
function unzip(bytes: Uint8Array<ArrayBuffer>) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The list of what is inside stands at the end.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('unreadable');
  const files = new Map<string, { at: number; size: number; packed: boolean }>();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('unreadable');
    const [name, extra, note] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name!)), {
      at: view.getUint32(at + 42, true),
      size: view.getUint32(at + 20, true),
      packed: view.getUint16(at + 10, true) === 8,
    });
    at += 46 + name! + extra! + note!;
  }
  return async (name: string): Promise<Document | undefined> => {
    const file = files.get(name);
    if (!file) return undefined;
    const from =
      file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true);
    const part = bytes.slice(from, from + file.size);
    const text = file.packed ? await inflated(part) : new TextDecoder().decode(part);
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    if (xml.querySelector('parsererror')) throw new Error('unreadable');
    return xml;
  };
}
/** Far more than a table holds: a small file made to fill the memory stops there. */
const MOST = 200 * 2 ** 20;
async function inflated(part: Uint8Array<ArrayBuffer>): Promise<string> {
  const reader = new Blob([part])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > MOST) {
      void reader.cancel();
      throw new Error('too_long');
    }
    text += decoder.decode(value, { stream: true });
  }
}

const all = (xml: Document | Element | undefined, name: string) =>
  xml ? [...xml.getElementsByTagNameNS('*', name)] : [];
const words = (e: Element) =>
  all(e, 't')
    // How a word is pronounced is not the word.
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent)
    .join('');

/** The formats that say a day. The ones below 50 are known by their number. */
function dayStyles(styles: Document | undefined): boolean[] {
  const own = new Map(
    all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]),
  );
  const cells = all(styles, 'cellXfs')[0];
  return all(cells, 'xf').map((x) => {
    const id = x.getAttribute('numFmtId') ?? '0';
    const code = own.get(id);
    if (code === undefined || code === null)
      return /^(1[4-9]|2[0-2]|2[7-9]|3[0-6]|4[5-7]|5[0-8])$/.test(id);
    // Words, colours and countries inside a format are not letters of a day.
    return /[dy]|(^|[^#0?])m/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  });
}
/** A day counted from the start of 1900, or of 1904. */
function dayFrom(serial: number, old: boolean): string {
  const days = old ? serial + 1462 : serial;
  const when = new Date(Math.round((days - 25569) * 86_400) * 1000).toISOString();
  return serial % 1 ? when.slice(0, 16).replace('T', ' ') : when.slice(0, 10);
}
const column = (ref: string) =>
  [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function readWorkbook(
  bytes: Uint8Array<ArrayBuffer>,
  lang: 'fr' | 'en',
): Promise<Sheet | undefined> {
  const open = unzip(bytes);
  const [book, links, shared, styles] = await Promise.all(
    ['workbook.xml', '_rels/workbook.xml.rels', 'sharedStrings.xml', 'styles.xml'].map((f) =>
      open(`xl/${f}`),
    ),
  );
  // The first one that is shown.
  const sheet = all(book, 'sheet').find((s) => !/hidden/i.test(s.getAttribute('state') ?? ''));
  const link = all(links, 'Relationship').find(
    (r) =>
      r.getAttribute('Id') ===
      [...(sheet?.attributes ?? [])].find((a) => a.localName === 'id' && a.prefix)?.value,
  );
  const target = link?.getAttribute('Target') ?? 'worksheets/sheet1.xml';
  const page = await open(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!page) throw new Error('unreadable');
  const texts = all(shared, 'si').map(words);
  const days = dayStyles(styles);
  const old = /^(1|true)$/.test(all(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '');
  const value = (c: Element): string => {
    const raw = all(c, 'v')[0]?.textContent ?? '';
    switch (c.getAttribute('t')) {
      case 's':
        return texts[Number(raw)] ?? '';
      case 'inlineStr':
        return words(c);
      case 'b':
        return { fr: ['non', 'oui'], en: ['no', 'yes'] }[lang][Number(raw)] ?? '';
      case 'e':
        return '';
      case 'str':
      case 'd':
        return raw;
    }
    if (!raw) return '';
    if (days[Number(c.getAttribute('s') ?? 0)]) return dayFrom(Number(raw), old);
    // Written by a machine: 0.1 + 0.2 is said as a person would.
    const number = String(Number(Number(raw).toPrecision(15)));
    return lang === 'fr' ? number.replace('.', ',') : number;
  };
  const rows: string[][] = [];
  const lines: number[] = [];
  for (const row of all(page, 'row')) {
    const cells: string[] = [];
    for (const [i, c] of all(row, 'c').entries()) {
      const ref = c.getAttribute('r');
      const at = ref ? column(ref) : i;
      if (at < SHEET.columns) cells[at] = value(c);
    }
    rows.push(Array.from(cells, (x) => x ?? ''));
    lines.push(Number(row.getAttribute('r')) || rows.length);
    if (rows.length > SHEET.rows + 50) break;
  }
  return sheetOf(rows, lines);
}

/** A file one chose, read here. */
export async function readFile(file: File, lang: 'fr' | 'en'): Promise<Sheet | undefined> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A zip says so by its first letters, whatever its name.
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return zipped ? readWorkbook(bytes, lang) : readSheet(decoded(bytes));
}
export { readSheet };
