import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { t } from '../i18n/index.ts';
import { drafts } from '../keep.ts';
import { Icon } from '../ui/icons.tsx';

/** Where one writes. What is not sent stays, even after going elsewhere. */
export function Composer({
  draft,
  placeholder,
  busy,
  onSend,
  children,
}: {
  draft: string;
  placeholder: string;
  busy: boolean;
  onSend(text: string): Promise<unknown>;
  children?: ReactNode;
}) {
  const [text, setText] = useState(() => drafts.read(draft));
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const e = box.current!;
    e.style.height = 'auto';
    e.style.height = `${Math.min(e.scrollHeight, 220)}px`;
  }, [text]);
  const change = (next: string) => {
    setText(next);
    drafts.write(draft, next);
  };
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const said = text.trim();
    if (!said || busy) return;
    // Kept until it has really left.
    onSend(said).then(
      () => change(''),
      () => {},
    );
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    // On a phone, Enter is a new line: the button sends.
    if (matchMedia('(pointer: coarse)').matches) return;
    send(e as unknown as FormEvent);
  };
  return (
    <form className="box ask" onSubmit={send}>
      <textarea
        ref={box}
        rows={1}
        maxLength={20_000}
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={key}
      />
      <div className="bt">
        {children}
        <span className="gr" />
        <button
          type="submit"
          className="btn pri ico"
          disabled={busy || !text.trim()}
          aria-label={t('send')}
          title={t('send')}
        >
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
