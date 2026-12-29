// A table as spreadsheets write it. The same in a browser and on the server.

export interface Sheet {
  head: string[];
  rows: string[][];
  /** Where each row stands in the file, the first line being 1: what is wrong is said with it. */
  lines: number[];
}
/** Beyond, it is not a table one brings in by hand. */
export const SHEET = { rows: 5000, columns: 100, cell: 20_000 };

/** Bytes as text: UTF-8, or what older spreadsheets write. */
export function decoded(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Cells between a separator; a quoted one may hold it, and lines of its own. */
function cells(text: string, apart: string): { rows: string[][]; lines: number[] } {
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let from = 1;
  const end = () => {
    row.push(cell);
    rows.push(row);
    lines.push(from);
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === apart) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      end();
      from = line;
    } else cell += c;
  }
  if (cell || row.length) end();
  return { rows, lines };
}

/** What separates the cells: whatever cuts the first lines into as many cells each. */
function separator(text: string): string {
  const start = text.slice(0, 20_000);
  let best = { apart: ';', score: 0 };
  for (const apart of [';', '\t', ',']) {
    const { rows } = cells(start, apart);
    const some = rows.slice(0, 30).filter((r) => r.some((x) => x.trim()));
    const n = some[0]?.length ?? 0;
    const score = n < 2 ? 0 : some.filter((r) => r.length === n).length / some.length + n / 1000;
    if (score > best.score) best = { apart, score };
  }
  return best.apart;
}

/** A table: its first line that is not empty names the columns. Nothing in it: undefined. */
export function sheetOf(all: string[][], lines = all.map((_, i) => i + 1)): Sheet | undefined {
  const clean = all.map((r) => r.map((c) => c.replace(/[\u00a0\u202f]/g, ' ').trim()));
  const first = clean.findIndex((r) => r.some(Boolean));
  if (first < 0) return undefined;
  const wide = Math.max(...clean.map((r) => r.findLastIndex(Boolean) + 1));
  const fit = (r: string[]) => Array.from({ length: wide }, (_, i) => r[i] ?? '');
  const kept = clean.flatMap((r, i) => (i > first && r.some(Boolean) ? [i] : []));
  return {
    head: fit(clean[first]!),
    rows: kept.map((i) => fit(clean[i]!)),
    lines: kept.map((i) => lines[i]!),
  };
}

/** Text from a file, or pasted out of a spreadsheet. */
export function readSheet(given: string): Sheet | undefined {
  let text = given.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  // Some spreadsheets say it themselves.
  const said = /^sep=(.)\n/i.exec(text)?.[1];
  if (said) text = text.slice(6);
  const { rows, lines } = cells(text, said ?? separator(text));
  return sheetOf(rows, said ? lines.map((n) => n + 1) : lines);
}
