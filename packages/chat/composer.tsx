import {
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Button,
  type Choice,
  type FileCard,
  FileIcon,
  Icon,
  IconButton,
  isPicture,
  Menu,
  size,
} from '@kete/ui';
import type { Present } from './conversation.tsx';
import { Dictate } from './dictate.tsx';
import { emphasis } from './emphasis.ts';
import { t } from './texts.ts';

/** Someone speaks instead of writing. */
export interface Dictation {
  /** How loud, from 0 to 1. */
  level(): number;
  /** They are done: what they said, in writing. */
  stop(): Promise<string>;
  /** They are done, and it leaves as it was said. No file: nothing was heard. */
  keep(): Promise<{ text: string; file?: FileCard }>;
  cancel(): void;
}
/** Something of the application that goes with the message. */
export interface Thing {
  id: string;
  face: ReactNode;
  name: string;
  note?: string;
  onRemove(): void;
}
/** `spoken`: the one of its files that holds the voice it was said with. */
export interface Leaving {
  text: string;
  files: string[];
  spoken?: string;
}
export interface ComposerProps {
  placeholder: string;
  busy?: boolean;
  /** What was being written: kept by the application, even after going elsewhere. */
  draft: string;
  onDraft(text: string): void;
  /** Nothing is cleared until it has really left. */
  onSend(message: Leaving): Promise<unknown>;
  /** Without it, no file can be joined. */
  upload?: ((file: File) => Promise<FileCard>) | undefined;
  /** Opens the microphone. Without it, one only writes. */
  dictate?: (() => Promise<Dictation>) | undefined;
  /** Files at most, and the bytes of each. */
  limits?: { files: number; bytes: number };
  /** Below what is written: what sending it will do. */
  hint?: ((text: string) => ReactNode) | undefined;
  /** Between the box and the button. */
  children?: ReactNode;
  /** What else one may add, behind the same « + » as files. */
  adds?: Choice[] | undefined;
  /** What was added, until it leaves. */
  things?: Thing[];
  /** Something already said is being said better: one keeps it, or lets it go. */
  rewriting?: { onCancel(): void; /** It holds something else than words. */ bare: boolean };
  /** Takes files from elsewhere, as when they are dropped on the conversation. */
  hand?: RefObject<{ take(files: Iterable<File>): void } | null> | undefined;
  autoFocus?: boolean;
  /** Those one may name: `@` proposes them. */
  present?: Present[];
}
const NOTHING: Thing[] = [];
interface Joined {
  key: number;
  file: File | FileCard;
  done?: FileCard;
  problem?: string;
  /** It is the voice of this message. */
  spoken?: boolean;
}

export function Composer({
  placeholder,
  busy,
  draft,
  onDraft,
  onSend,
  upload,
  dictate,
  limits = { files: 10, bytes: 20 * 2 ** 20 },
  hint,
  children,
  adds,
  things = NOTHING,
  rewriting,
  hand,
  autoFocus,
  present = [],
}: ComposerProps) {
  const list = useId();
  /** What is written after `@`, and where; null when no one is being named. */
  const [calling, setCalling] = useState<{ from: number; word: string } | null>(null);
  const [at, setAt] = useState(0);
  const [text, setText] = useState(draft);
  const [joined, setJoined] = useState<Joined[]>([]);
  const [full, setFull] = useState(false);
  const [speaking, setSpeaking] = useState<'no' | 'opening' | 'on' | 'writing'>('no');
  const voice = useRef<{ keep(): void }>(null);
  const count = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const e = box.current!;
    e.style.height = 'auto';
    e.style.height = `${Math.min(e.scrollHeight, 220)}px`;
  }, [text]);
  /** Where the cursor goes once a name is written: at once, for whoever types on without looking. */
  const cursor = useRef<number>(null);
  useLayoutEffect(() => {
    if (cursor.current === null) return;
    box.current!.focus();
    box.current!.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });

  // Chosen in a window: one goes on writing.
  const added = useRef(things.length);
  useEffect(() => {
    if (things.length > added.current) box.current!.focus();
    added.current = things.length;
  }, [things.length]);

  const change = (next: string) => {
    setText(next);
    onDraft(next);
  };
  const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const found = calling
    ? present.filter((p) =>
        p.name
          .split(/\s+/)
          .some((w, i, all) => flat(all.slice(i).join(' ')).startsWith(flat(calling.word))),
      )
    : [];
  /** Looks whether the words before the cursor call someone. */
  const listen = () => {
    const e = box.current!;
    const before = e.value.slice(0, e.selectionStart);
    const call = present.length
      ? /(?:^|[^\p{L}\p{N}])@([\p{L}\p{N}][^@\n]{0,30}|)$/u.exec(before)
      : null;
    const word = call?.[1] ?? '';
    setCalling(call ? { from: before.length - word.length, word } : null);
    if (word !== calling?.word) setAt(0);
  };
  const name = (p: Present) => {
    const after = calling!.from + calling!.word.length;
    const rest = text.slice(after);
    change(`${text.slice(0, calling!.from)}${p.name}${/^\s/.test(rest) ? '' : ' '}${rest}`);
    setCalling(null);
    cursor.current = calling!.from + p.name.length + 1;
  };
  const mark = (key: number, what: Partial<Joined>) =>
    setJoined((all) => all.map((j) => (j.key === key ? { ...j, ...what } : j)));
  const begin = ({ key, file }: Joined) => {
    if (file.size > limits.bytes)
      return mark(key, { problem: t('file_too_large', { size: size(limits.bytes) }) });
    mark(key, { problem: '' });
    upload!(file as File).then(
      (done) => mark(key, { done }),
      () => mark(key, { problem: t('file_failed') }),
    );
  };
  const take = (files: Iterable<File>) => {
    if (!upload) return;
    const room = limits.files - joined.length;
    const some = [...files];
    setFull(some.length > room);
    const added = some.slice(0, room).map((file) => ({ key: ++count.current, file }));
    setJoined((all) => [...all, ...added]);
    added.forEach(begin);
    box.current?.focus();
  };
  useImperativeHandle(hand, () => ({ take }));

  const ready = joined.every((j) => j.done);
  const aloud = speaking === 'on';
  const may =
    !busy &&
    ready &&
    speaking !== 'writing' &&
    (aloud || !!text.trim() || joined.length > 0 || things.length > 0 || !!rewriting?.bare);
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!may) return;
    if (aloud) return voice.current!.keep();
    // As it was: nothing is to be kept.
    if (rewriting && text.trim() === draft.trim()) return rewriting.onCancel();
    leave(text, joined);
  };
  const leave = (text: string, joined: Joined[]) => {
    const spoken = joined.find((j) => j.spoken)?.done!.id;
    const files = joined.map((j) => j.done!.id);
    onSend({ text: text.trim(), files, ...(spoken && { spoken }) }).then(
      () => {
        if (rewriting) return;
        // What was typed while it left is the next message.
        const now = box.current?.value ?? '';
        change(now.startsWith(text) ? now.slice(text.length).trimStart() : '');
        setJoined([]);
        setFull(false);
      },
      () => {},
    );
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (found.length && !e.nativeEvent.isComposing) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) setAt((at + step + found.length) % found.length);
      else if (e.key === 'Enter' || e.key === 'Tab') name(found[Math.min(at, found.length - 1)]!);
      else if (e.key === 'Escape') setCalling(null);
      if (step || ['Enter', 'Tab', 'Escape'].includes(e.key)) {
        e.stopPropagation();
        return e.preventDefault();
      }
    }
    if (emphasis(e)) return;
    if (rewriting && e.key === 'Escape') {
      e.stopPropagation();
      return rewriting.onCancel();
    }
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    // On a phone, Enter is a new line: the button sends.
    if (matchMedia('(pointer: coarse)').matches) return;
    send(e as unknown as FormEvent);
  };
  const paste = (e: ClipboardEvent) => {
    if (!upload || !e.clipboardData.files.length) return;
    e.preventDefault();
    take(e.clipboardData.files);
  };
  return (
    <form className="box" onSubmit={send}>
      {joined.length + things.length > 0 && (
        <ul className="tray">
          {things.map((thing) => (
            <li key={thing.id}>
              <span className="fi">{thing.face}</span>
              <span>
                <b>{thing.name}</b>
                {thing.note && <i>{thing.note}</i>}
              </span>
              <IconButton
                small
                icon="x"
                name={t('remove_file', { name: thing.name })}
                onClick={thing.onRemove}
              />
            </li>
          ))}
          {joined.map((j) => {
            const { name } = j.file;
            return (
              <li key={j.key} className={j.problem ? 'no' : ''}>
                {j.done && isPicture(j.done) ? (
                  <img src={j.done.url} alt="" />
                ) : (
                  <span className="fi">
                    <FileIcon file={j.done ?? j.file} size={18} />
                  </span>
                )}
                <span>
                  <b>{name}</b>
                  <i role="status">
                    {j.problem || (j.done ? size(j.file.size) : t('file_sending'))}
                  </i>
                </span>
                {j.problem && j.file.size <= limits.bytes && (
                  <IconButton
                    small
                    icon="undo"
                    name={t('file_try_again', { name })}
                    onClick={() => begin(j)}
                  />
                )}
                <IconButton
                  small
                  icon="x"
                  name={t('remove_file', { name })}
                  onClick={() => {
                    setJoined((all) => all.filter((x) => x.key !== j.key));
                    setFull(false);
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      {full && (
        <p className="bad" role="alert">
          {t('files_max', { n: limits.files })}
        </p>
      )}
      {found.length > 0 && (
        <ul className="call" role="listbox" id={list} aria-label={t('whom')}>
          {found.slice(0, 8).map((p, i) => (
            <li
              key={p.id}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === at}
              className={i === at ? 'on' : ''}
              // The box keeps the cursor: it goes on from there.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => name(p)}
            >
              {p.face}
              <span>
                <b>{p.name}</b>
                {p.note && <i>{p.note}</i>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={box}
        rows={1}
        maxLength={20_000}
        autoFocus={autoFocus}
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        aria-autocomplete={present.length ? 'list' : undefined}
        aria-controls={found.length ? list : undefined}
        aria-activedescendant={
          found.length ? `${list}-${Math.min(at, found.length - 1)}` : undefined
        }
        onChange={(e) => {
          change(e.target.value);
          listen();
        }}
        onSelect={listen}
        onBlur={() => setCalling(null)}
        onKeyDown={key}
        onPaste={paste}
      />
      <div className="bt">
        {!!adds?.length && (
          <Menu
            icon="plus"
            name={t('add')}
            choices={[
              ...(upload
                ? [
                    {
                      icon: 'clip' as const,
                      text: t('join_file'),
                      onClick: () => picker.current!.click(),
                    },
                  ]
                : []),
              ...adds,
            ]}
          />
        )}
        {upload && (
          <>
            {!adds?.length && (
              <IconButton
                icon="clip"
                name={t('join_file')}
                onClick={() => picker.current!.click()}
              />
            )}
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                take(e.target.files ?? []);
                e.target.value = '';
              }}
            />
          </>
        )}
        {children}
        {dictate && (
          <Dictate
            open={dictate}
            hand={voice}
            onState={setSpeaking}
            onWords={(words) => {
              const now = box.current!.value;
              change(now + (now && !/\s$/.test(now) ? ' ' : '') + words);
              box.current!.focus();
            }}
            onVoice={({ text: words, file }) => {
              // Held here first: if it cannot leave, it is still there to be sent again.
              const all = [...joined, { key: ++count.current, file, done: file, spoken: true }];
              const typed = [box.current!.value.trim(), words].filter(Boolean).join('\n\n');
              setJoined(all);
              change(typed);
              leave(typed, all);
            }}
          />
        )}
        <span className="gr">
          {aloud ? <span className="dct-s">{t('speaking_tip')}</span> : hint?.(text)}
        </span>
        {rewriting ? (
          <>
            <Button onClick={rewriting.onCancel}>{t('cancel')}</Button>
            <Button type="submit" kind="pri" disabled={!may}>
              {t('save')}
            </Button>
          </>
        ) : (
          <button
            type="submit"
            className="btn pri ico"
            disabled={!may}
            aria-label={t(aloud ? 'send_voice' : 'send')}
            title={t(aloud ? 'send_voice' : 'send')}
          >
            <Icon name="send" />
          </button>
        )}
      </div>
    </form>
  );
}
