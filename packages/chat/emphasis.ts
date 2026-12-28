import type { KeyboardEvent } from 'react';

const MARKS: Record<string, string> = { b: '**', i: '*' };

/** Ctrl B and Ctrl I, around the words chosen, or taken off them. The browser can undo it. */
export function emphasis(e: KeyboardEvent<HTMLTextAreaElement>): boolean {
  const mark = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && MARKS[e.key.toLowerCase()];
  if (!mark) return false;
  e.preventDefault();
  const box = e.currentTarget;
  const { value, selectionStart: from, selectionEnd: to } = box;
  const chosen = value.slice(from, to);
  // « * » alone: the two stars of bold are not two italics.
  const [before, after] = [value.slice(0, from), value.slice(to)];
  const [open, close] = [/\**$/.exec(before)![0].length, /^\**/.exec(after)![0].length];
  const has = (n: number) => (mark === '**' ? n >= 2 : n % 2 === 1);
  const write = (text: string) => document.execCommand('insertText', false, text);
  if (has(open) && has(close)) {
    box.setSelectionRange(from - mark.length, to + mark.length);
    if (chosen) write(chosen);
    else document.execCommand('delete');
    box.setSelectionRange(from - mark.length, to - mark.length);
  } else {
    write(mark + chosen + mark);
    box.setSelectionRange(from + mark.length, to + mark.length);
  }
  return true;
}
