import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { draw } from './drawn.ts';
import { around, block, type Gesture, link, next, paste, start } from './gestures.ts';
import { markdown } from './language.ts';

/** `|` is the caret; two of them, what is chosen. */
function at(marked: string) {
  const [a, b = -1] = [...marked.matchAll(/¦/g)].map((m) => m.index);
  const doc = marked.replaceAll('¦', '');
  return EditorState.create({
    doc,
    selection: b < 0 ? { anchor: a! } : { anchor: a!, head: b - 1 },
    extensions: [markdown],
  });
}
function show(state: EditorState) {
  const { from, to } = state.selection.main;
  const text = state.doc.toString();
  return from === to
    ? `${text.slice(0, from)}¦${text.slice(from)}`
    : `${text.slice(0, from)}¦${text.slice(from, to)}¦${text.slice(to)}`;
}
const done = (gesture: Gesture, marked: string) => {
  const state = at(marked);
  return show(state.update(gesture(state)).state);
};

describe('gestures', () => {
  it('puts a sign around words, and takes it off', () => {
    expect(done(around('**'), 'a ¦b¦ c')).toBe('a **¦b¦** c');
    expect(done(around('**'), 'a **¦b¦** c')).toBe('a ¦b¦ c');
    expect(done(around('*'), '**¦b¦**')).toBe('***¦b¦***');
    expect(done(around('*'), '***¦b¦***')).toBe('**¦b¦**');
    expect(done(around('**'), '***¦b¦***')).toBe('*¦b¦*');
    expect(done(around('**'), '¦')).toBe('**¦**');
    // Asked again at the end of what it holds: one goes on after it.
    expect(done(around('**'), 'a **b¦**')).toBe('a **b**¦');
    expect(done(around('*'), '**a** *b¦*')).toBe('**a** *b*¦');
  });
  it('starts lines with a sign, in place of theirs', () => {
    expect(done(start('- '), 'un¦')).toBe('- un¦');
    expect(done(start('- '), '- un¦')).toBe('un¦');
    expect(done(start('1. '), '¦- un\n- deux¦')).toBe('¦1. un\n2. deux¦');
    expect(done(start('## '), '# un¦')).toBe('## un¦');
  });
  it('goes on with a list, counts its steps again, ends on an empty point', () => {
    const enter = (marked: string) => {
      const state = at(marked);
      const change = next(state);
      return change && show(state.update(change).state);
    };
    expect(enter('- un¦')).toBe('- un\n- ¦');
    expect(enter('- [x] un¦')).toBe('- [x] un\n- [ ] ¦');
    expect(enter('1. un¦\n2. deux\n3. trois')).toBe('1. un\n2. ¦\n3. deux\n4. trois');
    expect(enter('- un\n- ¦')).toBe('- un\n¦');
    expect(enter('un¦')).toBeNull();
    expect(enter('¦- un')).toBeNull();
  });
  it('sets blocks apart, and chooses what is to fill in', () => {
    expect(done(block('| A | B |', 2, 3), 'un¦')).toBe('un\n\n| ¦A¦ | B |\n');
    expect(done(paste('- a\n- b'), 'un ¦')).toBe('un \n\n- a\n- b¦');
    expect(done(paste('mot'), 'un ¦')).toBe('un mot¦');
    expect(done(link, '¦ici¦')).toBe('[ici](https://¦)');
    expect(done(link, '¦https://a.fr¦')).toBe('[¦](https://a.fr)');
  });
});

describe('what is drawn', () => {
  /** What is hidden or replaced, as it reads in the text. */
  const over = (text: string, caret = 0, writing = false) => {
    const state = EditorState.create({
      doc: text,
      selection: { anchor: caret },
      extensions: [markdown],
    });
    const found: string[] = [];
    draw(state, writing).between(0, text.length, (from, to, d) => {
      const { spec } = d as { spec: { class?: string } };
      if (!spec.class) found.push(text.slice(from, to));
    });
    return found;
  };
  it('hides the signs, and never on the line being written', () => {
    const text = '# Titre\n\nun **mot** et `code`';
    expect(over(text)).toEqual(['# ', '**', '**', '`', '`']);
    expect(over(text, 2, true)).toEqual(['**', '**', '`', '`']);
  });
  it('draws points, boxes and tables', () => {
    expect(over('- un\n- [x] deux')).toEqual(['-', '- ', '[x]']);
    const table = '| A | B |\n| --- | --- |\n| 1 |  |';
    expect(over(`${table}\n\nfin`)).toEqual([table]);
    expect(over(`${table}\n\nfin`, 3, true)).toEqual([]);
  });
  it('keeps the address of a link without words', () => {
    expect(over('[ici](https://a.fr)')).toEqual(['[', '](https://a.fr)']);
    expect(over('[](https://a.fr)')).toEqual([]);
  });
});
