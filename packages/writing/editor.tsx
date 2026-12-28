import {
  acceptCompletion,
  autocompletion,
  type CompletionContext,
  completionKeymap,
  completionStatus,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Annotation, Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as shown } from '@codemirror/view';
import { Icon, type IconName } from '@kete/ui';
import { type Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { drawn } from './drawn.ts';
import { around, block, type Gesture, link, next, paste, start } from './gestures.ts';
import { markdown } from './language.ts';
import { pasted } from './pasted.ts';
import { t } from './texts.ts';

/** What is written, for whoever holds the field. */
export interface Hand {
  readonly text: string;
  /** Where the caret is. */
  readonly caret: number;
  focus(caret?: number): void;
}
export interface EditorProps {
  value: string;
  onChange(text: string): void;
  /** What is written here, read aloud. */
  name: string;
  placeholder?: string | undefined;
  bar: boolean;
  hand?: Ref<Hand> | undefined;
  /** A key, before the editor sees it. True: it is done with. */
  onKey?: ((e: KeyboardEvent) => boolean) | undefined;
  /** The caret moved, or something was written. */
  onCaret?: (() => void) | undefined;
  onLeave?: (() => void) | undefined;
  /** More that is read aloud of it, as a list it opens. */
  aria?: Record<string, string | undefined> | undefined;
  /** Files pasted. Without it, they are left out. */
  onFiles?: ((files: FileList) => void) | undefined;
  /** One was writing in the plain box: from where to where. */
  from?: { anchor: number; head: number } | null | undefined;
}

interface Offer {
  id: string;
  sign?: string;
  icon?: IconName;
  name: string;
  keys?: string;
  do: Gesture;
}
/** What the bar and « / » offer. */
const offers = (): Offer[] => {
  const [a, b] = [1, 2].map((n) => `${t('column')} ${n}`) as [string, string];
  return [
    { id: 'title', sign: 'T', name: t('title'), do: start('# ') },
    { id: 'subtitle', sign: 'T', name: t('subtitle'), do: start('## ') },
    { id: 'bold', sign: t('bold')[0]!, name: t('bold'), keys: 'Ctrl B', do: around('**') },
    { id: 'italic', sign: 'I', name: t('italic'), keys: 'Ctrl I', do: around('*') },
    { id: 'list', icon: 'list', name: t('list'), do: start('- ') },
    { id: 'steps', icon: 'steps', name: t('steps'), do: start('1. ') },
    { id: 'ticks', icon: 'tick', name: t('ticks'), do: start('- [ ] ') },
    { id: 'cited', icon: 'cited', name: t('cited'), do: start('> ') },
    { id: 'link', icon: 'link', name: t('link'), do: link },
    {
      id: 'table',
      icon: 'table',
      name: t('table'),
      do: block(`| ${a} | ${b} |\n| --- | --- |\n|  |  |`, 2, 2 + a.length),
    },
    { id: 'code', icon: 'code', name: t('code'), do: block('```\n\n```', 4) },
    { id: 'rule', icon: 'rule', name: t('rule'), do: block('---\n', 4) },
  ];
};

const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** « / » where a line begins: the same forms, by their name. */
function slash(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/^\s*\/[\p{L} ]*$/u);
  if (!typed) return null;
  const from = typed.from + typed.text.indexOf('/');
  const word = flat(typed.text.trim().slice(1));
  return {
    from: from + 1,
    filter: false,
    options: offers()
      .filter((o) =>
        flat(o.name)
          .split(' ')
          .some((_, i, all) => all.slice(i).join(' ').startsWith(word)),
      )
      .map((o) => ({
        label: o.name,
        apply: (view: EditorView, _: unknown, __: number, to: number) => {
          view.dispatch({ changes: { from, to } });
          view.dispatch(view.state.update(o.do(view.state), { userEvent: 'input' }));
        },
      })),
  };
}

const run = (gesture: (state: EditorState) => ReturnType<Gesture> | null) => (view: EditorView) => {
  const change = gesture(view.state);
  if (!change) return false;
  view.dispatch(view.state.update(change, { userEvent: 'input', scrollIntoView: true }));
  return true;
};
/** « [] » then a space is a box to tick. */
const boxes = EditorView.inputHandler.of((view, from, to, text) => {
  const line = view.state.doc.lineAt(from);
  if (text !== ' ' || from !== to || !/^\s*(- )?\[ ?\]$/.test(view.state.sliceDoc(line.from, from)))
    return false;
  const insert = '- [ ] ';
  view.dispatch({
    changes: { from: line.from, to: from, insert },
    selection: { anchor: line.from + insert.length },
    userEvent: 'input',
  });
  return true;
});
/** Down or up into a table that is drawn: the caret goes in it, and does not jump over. */
const into = (step: 1 | -1) => (view: EditorView) => {
  const { state } = view;
  const at = state.selection.main;
  const line = state.doc.lineAt(at.head);
  const to = line.number + step;
  if (!at.empty || to < 1 || to > state.doc.lines || line.text.startsWith('|')) return false;
  const beside = state.doc.line(to);
  if (!beside.text.startsWith('|')) return false;
  view.dispatch({
    selection: { anchor: beside.from + 2 > beside.to ? beside.to : beside.from + 2 },
  });
  return true;
};
/** Given by whoever holds the field, not written here. */
const Given = Annotation.define<true>();

/** The editor itself: it comes in a file of its own, when someone writes. */
export function Editor(props: EditorProps) {
  const { value, name, placeholder, bar, hand, from } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const look = useRef(new Compartment());
  const told = useRef(new Compartment());
  const latest = useRef(props);
  latest.current = props;
  /** What it said and that did not come back yet: an older one must not undo what is typed since. */
  const sent = useRef<string[]>([]);
  const [wide, setWide] = useState(false);
  const large = useRef(wide);
  large.current = wide;
  const [bare, setBare] = useState(false);

  useImperativeHandle(
    hand,
    () => ({
      get text() {
        return view.current?.state.doc.toString() ?? '';
      },
      get caret() {
        return view.current?.state.selection.main.head ?? 0;
      },
      focus(caret) {
        const v = view.current!;
        v.focus();
        if (caret !== undefined)
          v.dispatch({ selection: { anchor: Math.min(caret, v.state.doc.length) } });
      },
    }),
    [],
  );

  // Before whoever holds it looks at it.
  useLayoutEffect(() => {
    const nonce = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce;
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(
            EditorView.domEventHandlers({
              keydown: (e, v) => {
                // « / » is open: these are for it.
                if (completionStatus(v.state) === 'active' && !e.key.match(/^.$/u)) return false;
                if (e.isComposing || v.composing) return false;
                if (!latest.current.onKey?.(e)) {
                  // What stands around would close, and take with it the words being written.
                  if (e.key === 'Escape' && v.state.doc.length && !large.current)
                    e.stopPropagation();
                  return false;
                }
                e.preventDefault();
                return true;
              },
            }),
          ),
          nonce ? EditorView.cspNonce.of(nonce) : [],
          history(),
          markdown,
          EditorView.lineWrapping,
          look.current.of(drawn),
          boxes,
          autocompletion({ icons: false, override: [slash] }),
          EditorState.phrases.of({ Completions: t('forms') }),
          Prec.high(
            keymap.of([
              { key: 'Tab', run: acceptCompletion },
              { key: 'Mod-b', run: run(around('**')) },
              { key: 'Mod-i', run: run(around('*')) },
              { key: 'ArrowDown', run: into(1) },
              { key: 'ArrowUp', run: into(-1) },
              {
                key: 'Mod-Enter',
                run: (v) => {
                  v.dom.closest('form')?.requestSubmit();
                  return true;
                },
              },
            ]),
          ),
          keymap.of([
            ...completionKeymap,
            { key: 'Enter', run: run(next), shift: run(next) },
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          told.current.of([]),
          EditorView.domEventHandlers({
            blur: () => latest.current.onLeave?.(),
            paste: (e, v) => {
              const data = e.clipboardData;
              if (data?.files.length && latest.current.onFiles) {
                e.preventDefault();
                latest.current.onFiles(data.files);
                return true;
              }
              const plain = data?.getData('text/plain').trim() ?? '';
              const { from, to } = v.state.selection.main;
              // An address pasted on words makes a link of them.
              const text =
                from !== to && /^https?:\/\/\S+$/.test(plain)
                  ? `[${v.state.sliceDoc(from, to)}](${plain})`
                  : pasted(data?.getData('text/html') ?? '');
              if (!text) return false;
              e.preventDefault();
              v.dispatch(paste(text)(v.state), { userEvent: 'input.paste', scrollIntoView: true });
              return true;
            },
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((tr) => tr.annotation(Given))) {
              const text = u.state.doc.toString();
              sent.current.push(text);
              latest.current.onChange(text);
            }
            if (u.docChanged || u.selectionSet) latest.current.onCaret?.();
          }),
        ],
      }),
    });
    view.current = editor;
    if (from) {
      editor.focus();
      editor.dispatch({ selection: from });
    }
    return () => {
      view.current = null;
      editor.destroy();
    };
    // Made once: what changes after is told below.
  }, []);

  useLayoutEffect(() => {
    const v = view.current!;
    const known = sent.current.lastIndexOf(value);
    if (known >= 0) return void sent.current.splice(0, known + 1);
    if (v.state.doc.toString() === value) return;
    sent.current = [];
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: value },
      selection: { anchor: value.length },
      annotations: Given.of(true),
    });
  }, [value]);

  const said = JSON.stringify({
    'aria-label': name,
    'aria-placeholder': placeholder,
    spellcheck: 'true',
    ...props.aria,
  });
  useLayoutEffect(() => {
    const attributes = JSON.parse(said) as Record<string, string>;
    view.current!.dispatch({
      effects: told.current.reconfigure([
        EditorView.contentAttributes.of(attributes),
        attributes['aria-placeholder'] ? shown(attributes['aria-placeholder']) : [],
      ]),
    });
  }, [said]);

  const show = (plain: boolean) => {
    setBare(plain);
    view.current!.dispatch({ effects: look.current.reconfigure(plain ? [] : drawn) });
    view.current!.focus();
  };
  const tool = (
    id: string,
    title: string,
    face: React.ReactNode,
    act: () => void,
    pressed?: boolean,
  ) => (
    <button
      key={id}
      type="button"
      className={`ib sm wri-${id}`}
      aria-label={title}
      aria-pressed={pressed}
      title={title}
      // The caret stays in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={act}
    >
      {face}
    </button>
  );
  return (
    <div
      className={`wri-in${wide ? ' full' : ''}${bare ? ' bare' : ''}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !wide || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        setWide(false);
      }}
    >
      {(bar || wide) && (
        <div className="wri-bar" role="toolbar" aria-label={t('bar')}>
          {offers()
            .filter((o) => o.id !== 'rule')
            .map((o) =>
              tool(
                o.id,
                o.keys ? `${o.name} (${o.keys})` : o.name,
                o.icon ? <Icon name={o.icon} /> : o.sign,
                () => {
                  run(o.do)(view.current!);
                  view.current!.focus();
                },
              ),
            )}
          <span className="wri-end">
            {tool(
              'signs',
              t(bare ? 'source_off' : 'source'),
              <Icon name="hash" />,
              () => show(!bare),
              bare,
            )}
            {tool('wide', t(wide ? 'narrow' : 'wide'), <Icon name={wide ? 'x' : 'fit'} />, () => {
              setWide(!wide);
              view.current!.focus();
            })}
          </span>
        </div>
      )}
      <div ref={host} className="wri-t" />
    </div>
  );
}
