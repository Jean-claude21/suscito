import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { type EditorState, type Range, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

// Markdown shown in its form while it is written. The text never changes: its signs are only hidden, and
// come back on the line being written.

class Bullet extends WidgetType {
  override eq() {
    return true;
  }
  toDOM() {
    const dot = document.createElement('span');
    dot.className = 'wri-dot';
    dot.textContent = '•';
    return dot;
  }
}

class Tick extends WidgetType {
  readonly on: boolean;
  constructor(on: boolean) {
    super();
    this.on = on;
  }
  override eq(other: Tick) {
    return other.on === this.on;
  }
  toDOM() {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'wri-tick';
    box.checked = this.on;
    box.tabIndex = -1;
    return box;
  }
  override ignoreEvent() {
    return false;
  }
}

/** A table one is not writing in. A click goes to the cell. */
class Table extends WidgetType {
  readonly text: string;
  readonly rows: { at: number; draw(to: HTMLElement): void }[][];
  constructor(text: string, rows: Table['rows']) {
    super();
    this.text = text;
    this.rows = rows;
  }
  override eq(other: Table) {
    return other.text === this.text;
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div');
    box.className = 'md-table wri-table';
    const table = box.appendChild(document.createElement('table'));
    this.rows.forEach((row, r) => {
      const line = table.appendChild(document.createElement('tr'));
      row.forEach(({ at, draw }) => {
        const cell = line.appendChild(document.createElement(r ? 'td' : 'th'));
        draw(cell);
        cell.addEventListener('mousedown', (e) => {
          e.preventDefault();
          view.focus();
          view.dispatch({ selection: { anchor: view.posAtDOM(box) + at } });
        });
      });
    });
    return box;
  }
}

const TAGS: Record<string, string> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 'del',
  InlineCode: 'code',
};
/** The words of a cell in their form, their signs aside. */
function words(state: EditorState, node: SyntaxNode, to: HTMLElement) {
  let at = node.from;
  const say = (end: number) => {
    if (end > at) to.append(state.sliceDoc(at, end));
    at = Math.max(at, end);
  };
  for (let n = node.firstChild; n; n = n.nextSibling) {
    say(n.from);
    if (TAGS[n.name]) words(state, n, to.appendChild(document.createElement(TAGS[n.name]!)));
    else if (!/Mark$|^(URL|LinkTitle)$/.test(n.name)) words(state, n, to);
    at = n.to;
  }
  say(node.to);
}
function tableOf(state: EditorState, node: SyntaxNode) {
  const rows: Table['rows'] = [];
  for (let line = node.firstChild; line; line = line.nextSibling) {
    if (!/^Table(Header|Row)$/.test(line.name)) continue;
    // An empty cell is no node: the bars say where it is.
    const bars = line.getChildren('TableDelimiter');
    const cells = line.getChildren('TableCell');
    const row: Table['rows'][number] = [];
    for (let i = 0; i < bars.length - 1; i++) {
      const [from, to] = [bars[i]!.to, bars[i + 1]!.from];
      const cell = cells.find((c) => c.from >= from && c.to <= to);
      const at = (cell?.from ?? Math.min(from + 1, to)) - node.from;
      row.push({ at, draw: (box) => cell && words(state, cell, box) });
    }
    if (!row.length)
      row.push(
        ...cells.map((c) => ({
          at: c.from - node.from,
          draw: (box: HTMLElement) => words(state, c, box),
        })),
      );
    rows.push(row);
  }
  return new Table(state.sliceDoc(node.from, node.to), rows);
}

const hidden = Decoration.replace({});
const LOOK: Record<string, Decoration> = {
  StrongEmphasis: Decoration.mark({ class: 'wri-b' }),
  Emphasis: Decoration.mark({ class: 'wri-i' }),
  Strikethrough: Decoration.mark({ class: 'wri-s' }),
  InlineCode: Decoration.mark({ class: 'wri-c' }),
};
const sign = Decoration.mark({ class: 'wri-m' });
const LINES: Record<string, string> = {
  ATXHeading1: 'wri-h1',
  ATXHeading2: 'wri-h2',
  ATXHeading3: 'wri-h2',
  ATXHeading4: 'wri-h2',
  ATXHeading5: 'wri-h2',
  ATXHeading6: 'wri-h2',
  Blockquote: 'wri-q',
  FencedCode: 'wri-pre',
  Table: 'wri-pre',
  HorizontalRule: 'wri-hr',
};

/** What to draw over the text. `writing`: someone is in it. */
export function draw(state: EditorState, writing: boolean): DecorationSet {
  const { doc, selection } = state;
  const out: Range<Decoration>[] = [];
  const near = (from: number, to: number) =>
    writing && selection.ranges.some((r) => r.from <= to && r.to >= from);
  /** Whether nobody writes on these lines: their signs may hide. */
  const quiet = (from: number, to = from) => !near(doc.lineAt(from).from, doc.lineAt(to).to);
  /** A sign, hidden, or pale where one writes. */
  const mark = (from: number, to: number, hide: boolean) => {
    if (to > from) out.push((hide ? hidden : sign).range(from, to));
  };
  (ensureSyntaxTree(state, doc.length, 40) ?? syntaxTree(state)).iterate({
    enter: (node) => {
      const { name, from, to } = node;
      if (name === 'Table' && quiet(from, to)) {
        const widget = tableOf(state, node.node);
        if (widget.rows.length) {
          const [first, last] = [doc.lineAt(from).from, doc.lineAt(to).to];
          out.push(Decoration.replace({ widget, block: true }).range(first, last));
          return false;
        }
      }
      if (LINES[name])
        for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++)
          out.push(Decoration.line({ class: LINES[name] }).range(doc.line(n).from));
      if (LOOK[name]) out.push(LOOK[name].range(from, to));
      if (name === 'HorizontalRule') mark(from, to, quiet(from));
      else if (name === 'HeaderMark')
        mark(from, to + (doc.sliceString(to, to + 1) === ' ' ? 1 : 0), quiet(from));
      else if (['EmphasisMark', 'StrikethroughMark', 'QuoteMark'].includes(name))
        mark(from, to, quiet(from));
      else if (name === 'CodeMark' && node.node.parent?.name === 'InlineCode')
        mark(from, to, quiet(from));
      else if (name === 'Link' && node.node.getChild('URL')) {
        const [open, close] = node.node.getChildren('LinkMark');
        if (!open || !close || doc.lineAt(from).number !== doc.lineAt(to).number) return;
        if (close.from > open.to)
          out.push(Decoration.mark({ class: 'wri-a' }).range(open.to, close.from));
        // Without words, its address is all there is to see.
        const hide = quiet(from) && close.from > open.to;
        mark(open.from, open.to, hide);
        mark(close.from, to, hide);
      } else if (name === 'ListMark' && node.node.parent?.parent?.name === 'BulletList') {
        if (near(from, to)) return;
        const item = node.node.nextSibling;
        // A box stands for the sign of its line.
        if (item?.firstChild?.name === 'TaskMarker') mark(from, item.from, true);
        else out.push(Decoration.replace({ widget: new Bullet() }).range(from, to));
      } else if (name === 'TaskMarker' && !near(from, to)) {
        const widget = new Tick(/x/i.test(doc.sliceString(from, to)));
        out.push(Decoration.replace({ widget }).range(from, to));
      }
    },
  });
  return Decoration.set(out, true);
}

const written = StateEffect.define<boolean>();
interface Drawn {
  writing: boolean;
  over: DecorationSet;
}
const field = StateField.define<Drawn>({
  create: (state) => ({ writing: false, over: draw(state, false) }),
  update(was, tr) {
    const writing = tr.effects.find((e) => e.is(written))?.value ?? was.writing;
    if (
      writing === was.writing &&
      !tr.docChanged &&
      !tr.selection &&
      syntaxTree(tr.startState) === syntaxTree(tr.state)
    )
      return was;
    return { writing, over: draw(tr.state, writing) };
  },
  provide: (f) => EditorView.decorations.from(f, (d) => d.over),
});

export const drawn = [
  field,
  EditorView.focusChangeEffect.of((_, writing) => written.of(writing)),
  EditorView.domEventHandlers({
    // Ticked where it is: the caret does not move to it.
    mousedown(event, view) {
      const box = event.target as HTMLElement;
      if (!box.classList.contains('wri-tick')) return false;
      const at = view.posAtDOM(box);
      const now = view.state.sliceDoc(at, at + 3);
      if (!/^\[[ xX]\]$/.test(now)) return false;
      event.preventDefault();
      view.dispatch({
        changes: { from: at + 1, to: at + 2, insert: now[1] === ' ' ? 'x' : ' ' },
        userEvent: 'input',
      });
      return true;
    },
    // The browser would tick it a second time.
    click: (event) => {
      const tick = (event.target as HTMLElement).classList.contains('wri-tick');
      if (tick) event.preventDefault();
      return tick;
    },
  }),
];
