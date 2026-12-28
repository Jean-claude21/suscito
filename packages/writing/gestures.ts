import type { ChangeSpec, EditorState, TransactionSpec } from '@codemirror/state';

/** What the bar, the keys and « / » do to the text. Done again, a gesture undoes itself. */
export type Gesture = (state: EditorState) => TransactionSpec;

/** Puts a sign around what is chosen, or takes it off. `**`, `*`, `~~` or a backquote. */
export const around =
  (sign: string): Gesture =>
  (state) => {
    const { from, to } = state.selection.main;
    const n = sign.length;
    const mark = sign[0]!;
    const line = state.doc.lineAt(from);
    const end = state.doc.lineAt(to);
    let [open, close] = [0, 0];
    while (state.sliceDoc(from - open - 1, from - open) === mark && from - open > line.from) open++;
    while (state.sliceDoc(to + close, to + close + 1) === mark && to + close < end.to) close++;
    // The two stars of bold are not two italics.
    const has = (all: number) => (mark === '*' && n === 1 ? all % 2 === 1 : all >= n);
    if (has(open) && has(close))
      return {
        changes: [
          { from: from - n, to: from },
          { from: to, to: to + n },
        ],
        selection: { anchor: from - n, head: to - n },
      };
    // Written inside it, up to its end: it is over, and what follows is as before.
    const told = state.sliceDoc(line.from, from);
    const signs = (n === 1 ? told.replaceAll(sign + sign, '') : told).split(sign).length - 1;
    if (from === to && has(close) && !open && signs % 2) return { selection: { anchor: to + n } };
    return {
      changes: [
        { from, insert: sign },
        { from: to, insert: sign },
      ],
      selection: { anchor: from + n, head: to + n },
    };
  };

/** What a line starts with: a title, a box to tick, a list, a step, a quote. */
const START = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/;

/** Starts the chosen lines with a sign, in place of the one they have; or takes it off. */
export const start =
  (sign: string): Gesture =>
  (state) => {
    const { from, to, anchor, head } = state.selection.main;
    const first = state.doc.lineAt(from).number;
    const last = state.doc.lineAt(to).number;
    const lines = Array.from({ length: last - first + 1 }, (_, i) => state.doc.line(first + i));
    const signOf = (i: number) => (/^\d/.test(sign) ? `${i + 1}. ` : sign);
    const has = lines.map((l) => START.exec(l.text)!);
    const same = has.every((h, i) => h[2] === signOf(i));
    const changes = state.changes(
      lines.map((l, i) => {
        const at = l.from + has[i]![1]!.length;
        return {
          from: at,
          to: at + (has[i]![2]?.length ?? 0),
          insert: same ? '' : signOf(i),
        };
      }),
    );
    // The caret stays after the sign, where one writes.
    return {
      changes,
      selection: { anchor: changes.mapPos(anchor, 1), head: changes.mapPos(head, 1) },
    };
  };

/** Puts a block on lines of its own, then chooses the part to fill in: places in the block. */
export const block =
  (text: string, first: number, to = first): Gesture =>
  (state) => {
    const line = state.doc.lineAt(state.selection.main.to);
    const alone = !line.text.trim();
    const before = alone ? '' : '\n\n';
    const from = alone ? line.from : line.to;
    const at = from + before.length;
    // An empty line below: a table would take the next line for one of its own.
    const last = line.number === state.doc.lines;
    const after = last || state.doc.line(line.number + 1).text.trim() ? '\n' : '';
    return {
      changes: { from, to: line.to, insert: before + text + after },
      selection: { anchor: at + first, head: at + to },
    };
  };

/** Makes a link of what is chosen; its address is then to write. */
export const link: Gesture = (state) => {
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to);
  const address = /^https?:\/\/\S+$/.test(text);
  const insert = address ? `[](${text})` : `[${text}](https://)`;
  const anchor = address || !text ? from + 1 : from + insert.length - 1;
  return { changes: { from, to, insert }, selection: { anchor } };
};

/** Pastes a text; what stands on several lines is set apart from what is around it. */
export const paste =
  (text: string): Gesture =>
  (state) => {
    const { from, to } = state.selection.main;
    const apart = text.includes('\n') || /^(#{1,6} |> |[-*+] |\d+\. )/.test(text);
    const before = apart && state.sliceDoc(state.doc.lineAt(from).from, from).trim() ? '\n\n' : '';
    const after = apart && state.sliceDoc(to, state.doc.lineAt(to).to).trim() ? '\n\n' : '';
    return {
      changes: { from, to, insert: before + text + after },
      selection: { anchor: from + before.length + text.length },
    };
  };

const ITEM = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> )/;
/** A new line: a list goes on, its steps are counted again, and an empty point ends it. Else nothing. */
export function next(state: EditorState): TransactionSpec | null {
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const [sign, indent, mark, n, dot] = ITEM.exec(line.text) ?? [];
  if (!sign || from < line.from + sign.length || to > line.to) return null;
  if (!line.text.slice(sign.length).trim())
    return { changes: { from: line.from, to: line.to }, selection: { anchor: line.from } };
  const again = n ? `${Number(n) + 1}${dot} ` : mark!.replace(/\[.\]/, '[ ]');
  const insert = `\n${indent}${again}`;
  const changes: ChangeSpec[] = [{ from, to, insert }];
  if (n)
    for (let i = line.number + 1, count = Number(n) + 2; i <= state.doc.lines; i++, count++) {
      const below = state.doc.line(i);
      const [, inside, , was] = ITEM.exec(below.text) ?? [];
      if (inside !== indent || !was) break;
      const at = below.from + inside!.length;
      changes.push({ from: at, to: at + was.length, insert: String(count) });
    }
  return { changes, selection: { anchor: from + insert.length } };
}
