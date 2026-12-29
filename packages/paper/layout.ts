// Where each thing stands on each page. What a screen draws and what the PDF holds both come from here.
import type { Fact, Mark, Page, Paper, Part } from './paper.ts';
import { SHEET } from './paper.ts';
import { type Measure, paragraphs, wrapped } from './words.ts';

const SIDE = 51;
const TOP = 51;
const INK = '#1d1f21';
const SOFT = '#5d6265';
const RULE = '#d9dcde';
const WIDTH = SHEET.width - 2 * SIDE;
const SIZE = 9.5;
const LINE = 1.45;
const GAP = 20;

export function layout(paper: Paper, measure: Measure): Page[] {
  const pages: Page[] = [[]];
  let y = TOP;
  const foot = paper.foot?.trim()
    ? wrapped(paper.foot.trim(), WIDTH - 60, 7.5, false, measure).slice(0, 6)
    : [];
  /** Where what is said stops, and the foot begins. */
  const bottom = SHEET.height - 40 - Math.max(foot.length, 1) * 11 - 16;

  const put = (mark: Mark) => void pages.at(-1)!.push(mark);
  const turn = () => {
    pages.push([]);
    y = TOP;
  };
  /** Goes to the next page when this does not fit under what is there. */
  const room = (height: number) => {
    if (y + height > bottom && y > TOP) turn();
  };
  const write = (
    text: string,
    x: number,
    at: number,
    { size = SIZE, bold = false, color = INK, from = 'start' as 'start' | 'middle' | 'end' } = {},
  ) => {
    if (text) put({ is: 'text', x, y: at, size, bold, color, from, text });
  };
  /** Lines one under the other, from this height; returns where they end. */
  const stack = (
    lines: string[],
    x: number,
    at: number,
    style: Parameters<typeof write>[3] = {},
  ) => {
    const size = style.size ?? SIZE;
    lines.forEach((line, i) => write(line, x, at + size + i * size * LINE, style));
    return at + lines.length * size * LINE;
  };
  const cut = (text: string, width: number, size = SIZE, bold = false) =>
    wrapped(text, width, size, bold, measure);
  const heading = (text: string | undefined, follows = 40) => {
    if (!text) return;
    room(22 + follows);
    y = stack(cut(text, WIDTH, 10.5, true), SIDE, y, {
      size: 10.5,
      bold: true,
      color: paper.color,
    });
    y += 5;
  };

  function head() {
    const half = WIDTH / 2 - 10;
    let left = y;
    const { logo, name } = paper.from;
    if (logo) {
      const scale = Math.min(150 / logo.width, 48 / logo.height, 1);
      const [width, height] = [logo.width * scale, logo.height * scale];
      put({ is: 'logo', x: SIDE, y, width, height });
      left += height + 8;
    }
    left = stack(cut(name, half, 11, true), SIDE, left, { size: 11, bold: true });
    const end = SHEET.width - SIDE;
    let right = stack(cut(paper.title, half, 20, true), end, y - 3, {
      size: 20,
      bold: true,
      color: paper.color,
      from: 'end',
    });
    if (paper.number) right = stack([paper.number], end, right, { color: SOFT, from: 'end' });
    y = Math.max(left, right) + GAP + 6;
  }

  function people() {
    const { to, beside, subject } = paper;
    const half = WIDTH / 2 - 10;
    let [left, right] = [y, y];
    if (to) {
      left = stack([to.label], SIDE, left, { size: 8, color: SOFT });
      left = stack(cut(to.name, half, 10.5, true), SIDE, left, { size: 10.5, bold: true });
      left = stack(
        to.lines.flatMap((l) => cut(l, half)),
        SIDE,
        left,
      );
    }
    // Alone, they stand where one begins to read.
    const x = to ? SIDE + WIDTH / 2 + 10 : SIDE;
    for (const { label, value } of beside) {
      right = stack(cut(label, half, 8), x, right, { size: 8, color: SOFT });
      right = stack(cut(value, half, SIZE, true), x, right, { bold: true }) + 4;
    }
    if (to || beside.length) y = Math.max(left, right) + GAP;
    if (subject) {
      y = stack(cut(subject, WIDTH, 12, true), SIDE, y, { size: 12, bold: true }) + 12;
    }
  }

  /** Two by two, each under its name. */
  function facts(all: Fact[]) {
    const half = WIDTH / 2 - 10;
    for (let i = 0; i < all.length; i += 2) {
      const pair = all.slice(i, i + 2).map((f) => ({
        label: cut(f.label, half, 8),
        value: cut(f.value, half),
      }));
      const height = Math.max(
        ...pair.map((f) => f.label.length * 8 * LINE + f.value.length * SIZE * LINE),
      );
      room(height + 8);
      pair.forEach((f, n) => {
        const x = SIDE + n * (WIDTH / 2 + 10);
        stack(f.value, x, stack(f.label, x, y, { size: 8, color: SOFT }));
      });
      y += height + 8;
    }
    y += GAP - 8;
  }

  function text(part: Part & { kind: 'text' }) {
    heading(part.label);
    for (const { text, bold = false, dot, deep = 0 } of paragraphs(part.text)) {
      const into = dot ? 14 + deep * 12 : 0;
      cut(text, WIDTH - into, SIZE, bold).forEach((line, i) => {
        room(SIZE * LINE);
        if (dot && !i) write(dot, SIDE + into - 12, y + SIZE, { color: SOFT });
        y = stack([line], SIDE + into, y, { bold });
      });
      y += dot ? 2 : 6;
    }
    y += GAP - 6;
  }

  function table({ label, head, rows }: Part & { kind: 'table' }) {
    heading(label, 60);
    const PAD = 10;
    const size = head.length > 6 ? 8 : 9;
    const widths = shared(head, rows, size);
    const at = widths.map((_, i) => SIDE + widths.slice(0, i).reduce((a, b) => a + b + PAD, 0));
    const line = (cells: string[], style: { bold?: boolean; color?: string }) => {
      const all = head.map((_, i) => cut(cells[i] ?? '', widths[i]!, size, style.bold));
      const height = Math.max(...all.map((c) => c.length)) * size * LINE + 11;
      return {
        height,
        draw() {
          all.forEach((c, i) =>
            stack(c, head[i]!.right ? at[i]! + widths[i]! : at[i]!, y + 5, {
              ...style,
              size,
              from: head[i]!.right ? 'end' : 'start',
            }),
          );
          y += height;
        },
      };
    };
    const top = line(
      head.map((h) => h.text),
      { bold: true, color: SOFT },
    );
    const begin = () => {
      top.draw();
      put({ is: 'rule', x: SIDE, y, width: WIDTH, color: paper.color });
    };
    const lines = rows.map((r) => line(r, {}));
    room(top.height + (lines[0]?.height ?? 0));
    begin();
    for (const one of lines) {
      // A line is never cut in two, and its columns are named again on each page.
      if (y + one.height > bottom && y > TOP + top.height) {
        turn();
        begin();
      }
      one.draw();
      put({ is: 'rule', x: SIDE, y, width: WIDTH, color: RULE });
    }
    y += GAP;
  }
  /** Each column as wide as it needs, and the long ones share what is left. */
  function shared(head: { text: string; right?: boolean }[], rows: string[][], size: number) {
    const free = WIDTH - 10 * (head.length - 1);
    const wide = head.map((h, i) =>
      Math.max(
        measure(h.text, size, true),
        ...rows.map((r) =>
          Math.max(...(r[i] ?? '').split('\n').map((x) => measure(x, size, false))),
        ),
        18,
      ),
    );
    const sum = wide.reduce((a, b) => a + b, 0);
    // The room that is left goes to the first column that holds words.
    if (sum <= free) {
      const first = Math.max(
        head.findIndex((h) => !h.right),
        0,
      );
      return wide.map((w, i) => (i === first ? w + free - sum : w));
    }
    const fair = free / head.length;
    const small = wide.map((w) => w <= fair);
    const taken = wide.reduce((a, w, i) => a + (small[i] ? w : 0), 0);
    const large = wide.reduce((a, w, i) => a + (small[i] ? 0 : w), 0);
    return wide.map((w, i) => (small[i] ? w : ((free - taken) * w) / large));
  }

  function totals() {
    if (!paper.totals.length) return;
    const width = 230;
    const x = SHEET.width - SIDE - width;
    const lines = paper.totals.map((t) => ({
      ...t,
      size: t.strong ? 11 : SIZE,
      said: cut(t.label, width - 95, t.strong ? 11 : SIZE, t.strong),
    }));
    // Together, or on the next page together.
    room(lines.reduce((a, l) => a + l.said.length * l.size * LINE + 6, 0));
    for (const { said, value, strong = false, size } of lines) {
      if (strong) {
        put({ is: 'rule', x, y: y + 1, width, color: paper.color });
        y += 6;
      }
      const style = { size, bold: strong, color: strong ? paper.color : INK };
      stack([value], SHEET.width - SIDE, y, { ...style, from: 'end' });
      y = stack(said, x, y, { ...style, color: strong ? paper.color : SOFT }) + 5;
    }
    y += GAP;
  }

  function sign() {
    if (!paper.sign?.trim()) return;
    const width = 230;
    const said = cut(paper.sign.trim(), width, 8);
    room(said.length * 8 * LINE + 70);
    const x = SHEET.width - SIDE - width;
    y = stack(said, x, y, { size: 8, color: SOFT }) + 62;
    put({ is: 'rule', x, y, width, color: RULE });
    y += GAP;
  }

  head();
  people();
  for (const part of paper.parts) {
    if (part.kind === 'facts') facts(part.facts);
    else if (part.kind === 'text') text(part);
    else table(part);
  }
  totals();
  if (paper.end?.trim()) text({ kind: 'text', text: paper.end });
  sign();
  return pages.map((page, i) => {
    const last = SHEET.height - 40;
    const start = last - (foot.length - 1) * 11;
    const marks: Mark[] = foot.map((line, n) => ({
      is: 'text',
      x: SHEET.width / 2,
      y: start + n * 11,
      size: 7.5,
      bold: false,
      color: SOFT,
      from: 'middle',
      text: line,
    }));
    if (pages.length > 1)
      marks.push({
        is: 'text',
        x: SHEET.width - SIDE,
        y: last,
        size: 7.5,
        bold: false,
        color: SOFT,
        from: 'end',
        text: `${i + 1} / ${pages.length}`,
      });
    return [...page, ...marks];
  });
}
