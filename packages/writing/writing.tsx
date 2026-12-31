import { Markdown, number } from '@kete/ui';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { Editor as EditorType, EditorProps, Hand } from './editor.tsx';
import { t } from './texts.ts';

export interface WritingProps extends Omit<EditorProps, 'bar' | 'from' | 'name'> {
  /** Said above it. Without it, `name` is read aloud. */
  label?: ReactNode;
  name?: string | undefined;
  help?: ReactNode;
  /** The forms, above the text. */
  bar?: boolean;
  /** The most characters it holds. Beyond, nothing is cut, and it cannot be kept. */
  max?: number;
  required?: boolean;
  /** Lines it shows at first. */
  rows?: number;
  autoFocus?: boolean | undefined;
  className?: string;
}

let Loaded: typeof EditorType | undefined;
const load = () => import('./editor.tsx').then((m) => (Loaded = m.Editor));

/**
 * Where a long text is written. A plain box stands there until the editor has come; what is typed
 * meanwhile goes on in it. Inside a disabled fieldset, it is only read.
 */
export function Writing({
  label,
  name = typeof label === 'string' ? label : '',
  help,
  bar = true,
  max,
  required,
  rows = 4,
  autoFocus,
  className = '',
  hand,
  ...rest
}: WritingProps) {
  const { value } = rest;
  const [Editor, setEditor] = useState(() => Loaded);
  const [from, setFrom] = useState<EditorProps['from']>(
    Loaded && autoFocus ? { anchor: value.length, head: value.length } : null,
  );
  const [closed, setClosed] = useState(false);
  const [empty, setEmpty] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLTextAreaElement>(null);
  const inner = useRef<Hand>(null);
  useImperativeHandle(hand, () => handOf(inner), []);

  useLayoutEffect(() => {
    setClosed(!!root.current!.closest('fieldset:disabled'));
  });
  useEffect(() => {
    if (Editor) return;
    let gone = false;
    const take = () => {
      const box = plain.current;
      if (gone || !Loaded) return;
      const inside = !!box && document.activeElement === box;
      // On a phone, the keyboard would close: it waits until they have left the box.
      if (inside && matchMedia('(pointer: coarse)').matches)
        return box.addEventListener('blur', take, { once: true });
      if (inside) setFrom({ anchor: box.selectionStart, head: box.selectionEnd });
      const Come = Loaded;
      setEditor(() => Come);
    };
    // At once: whoever enters the box between the look at it and the change would write nowhere.
    const come = () => flushSync(take);
    // It cannot come, as without a network: one writes in the plain box.
    load().then(come, () => {});
    return () => {
      gone = true;
    };
  }, [Editor]);

  const over = max !== undefined && value.length > max;
  const wrong = over
    ? t('too_long', { n: number(value.length), max: number(max) })
    : empty && !value.trim()
      ? t('needed')
      : '';
  const field = closed ? (
    <div className="wri-read">{value.trim() ? <Markdown text={value} hand /> : null}</div>
  ) : Editor ? (
    <Editor {...rest} name={name} bar={bar} hand={inner} from={from} />
  ) : (
    <Plain {...rest} {...{ name, rows, autoFocus }} hand={inner} box={plain} />
  );
  return (
    <div
      ref={root}
      className={`${label ? 'fd ' : ''}${className}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).matches('.wri-l')) inner.current?.focus();
      }}
    >
      {label && <span className="wri-l">{label}</span>}
      <div className={`wri${closed ? ' closed' : ''}`} style={{ '--rows': rows } as object}>
        {field}
        {!closed && (required || max !== undefined) && (
          <Check
            value={value}
            required={!!required}
            problem={over ? wrong : ''}
            onProblem={() => {
              setEmpty(true);
              inner.current?.focus();
            }}
          />
        )}
      </div>
      {wrong ? (
        <small className="bad" role="alert">
          {wrong}
        </small>
      ) : max !== undefined && value.length > max * 0.9 ? (
        <small className="tx">{t('length', { n: number(value.length), max: number(max) })}</small>
      ) : null}
      {help && <small className="tx">{help}</small>}
    </div>
  );
}

const handOf = (inner: RefObject<Hand | null>): Hand => ({
  get text() {
    return inner.current?.text ?? '';
  },
  get caret() {
    return inner.current?.caret ?? 0;
  },
  focus: (caret) => inner.current?.focus(caret),
});

/** The form around asks it, as any other field: may this be kept? */
function Check({
  value,
  required,
  problem,
  onProblem,
}: {
  value: string;
  required: boolean;
  problem: string;
  onProblem(): void;
}) {
  const box = useCallback(
    (e: HTMLTextAreaElement | null) =>
      e?.setCustomValidity(problem || (required && !value.trim() ? t('needed') : '')),
    [problem, required, value],
  );
  return (
    <textarea
      ref={box}
      className="sr"
      tabIndex={-1}
      aria-hidden
      value={value}
      onChange={() => {}}
      onInvalid={(e) => {
        e.preventDefault();
        // Only the first one takes the caret.
        if (e.currentTarget.form?.querySelector(':invalid:not(fieldset)') === e.currentTarget)
          onProblem();
      }}
    />
  );
}

/** Until the editor has come, or when it cannot. */
function Plain({
  value,
  onChange,
  name,
  placeholder,
  rows,
  autoFocus,
  hand,
  box,
  onKey,
  onCaret,
  onLeave,
  onFiles,
  aria,
}: Omit<EditorProps, 'bar' | 'from'> & {
  rows: number;
  autoFocus: boolean | undefined;
  hand: Ref<Hand>;
  box: RefObject<HTMLTextAreaElement | null>;
}) {
  useImperativeHandle(hand, () => ({
    get text() {
      return box.current?.value ?? '';
    },
    get caret() {
      return box.current?.selectionStart ?? 0;
    },
    focus(caret) {
      box.current?.focus();
      if (caret !== undefined) box.current?.setSelectionRange(caret, caret);
    },
  }));
  return (
    <textarea
      ref={box}
      className="wri-p"
      {...aria}
      rows={rows}
      autoFocus={autoFocus}
      aria-label={name}
      placeholder={placeholder}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        onCaret?.();
      }}
      onSelect={onCaret}
      onBlur={onLeave}
      onKeyDown={(e) => {
        if (!e.nativeEvent.isComposing && onKey?.(e.nativeEvent)) e.preventDefault();
      }}
      onPaste={(e) => {
        if (!onFiles || !e.clipboardData.files.length) return;
        e.preventDefault();
        onFiles(e.clipboardData.files);
      }}
    />
  );
}
