import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useLayoutEffect, useId, useRef, useState } from 'react';
import { t } from './texts.ts';
import { Icon, type IconName } from './icons.tsx';
import { errorText } from './toast.tsx';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'pri' | 'gh' | '';
  icon?: IconName;
  busy?: boolean;
};
export const Button = ({
  kind = '',
  icon,
  busy,
  children,
  disabled,
  className = '',
  ...rest
}: ButtonProps) => (
  <button
    type="button"
    className={`btn ${kind} ${className}`}
    disabled={disabled || busy}
    {...rest}
  >
    {icon && <Icon name={icon} size={15} />}
    {children && <span>{children}</span>}
  </button>
);
/** A button that is only an icon always says its name. */
export const IconButton = ({
  icon,
  face,
  name,
  small,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  /** Someone, in the place of the icon. */
  face?: ReactNode;
  name: string;
  small?: boolean;
}) => (
  <button
    type="button"
    className={`ib ${small ? 'sm' : ''} ${className}`}
    aria-label={name}
    title={name}
    {...rest}
  >
    {face ?? <Icon name={icon} size={small ? 14 : 16} />}
  </button>
);

export function Seg<const V extends string>({
  options,
  value,
  onChange,
  name,
  small,
  disabled,
}: {
  options: [NoInfer<V>, string][];
  value: V;
  onChange: (value: NoInfer<V>) => void;
  name: string;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={`seg ${small ? 'sm' : ''}`} role="group" aria-label={name}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className={v === value ? 'on' : ''}
          aria-pressed={v === value}
          disabled={disabled}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function PageHead({
  title,
  back,
  children,
}: {
  title: ReactNode;
  back?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="ph">
      {back}
      <h1>{title}</h1>
      <div className="acts">{children}</div>
    </header>
  );
}

export const Field = ({
  label,
  help,
  children,
}: {
  label: ReactNode;
  help?: ReactNode;
  children: ReactNode;
}) => (
  <label className="fd">
    <span>{label}</span>
    {children}
    {help && <small className="tx">{help}</small>}
  </label>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="empty">{children}</div>
);
export const Loading = () => (
  <div className="empty" role="status">
    <p className="tx">{t('loading')}</p>
  </div>
);
export const Problem = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="empty" role="alert">
    <p>{errorText(error)}</p>
    {retry && <Button onClick={retry}>{t('try_again')}</Button>}
  </div>
);
export const FormError = ({ error }: { error: unknown }) =>
  error ? (
    <p className="bad" role="alert">
      {errorText(error)}
    </p>
  ) : null;

/** A password, that one may look at. */
export function Password({
  label,
  autoComplete,
  name,
}: {
  label: string;
  autoComplete: string;
  name: string;
}) {
  const [seen, see] = useState(false);
  const id = useId();
  return (
    <div className="fd">
      <span>
        <label htmlFor={id}>{label}</label>
      </span>
      <span className="pw-in">
        <input
          id={id}
          className="inp"
          name={name}
          type={seen ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          maxLength={200}
        />
        <button
          type="button"
          className="lnk"
          aria-pressed={seen}
          aria-controls={id}
          onClick={() => see(!seen)}
        >
          {seen ? t('hide') : t('show')}
          <span className="sr"> {label}</span>
        </button>
      </span>
    </div>
  );
}

/** A window over the page: focus stays inside, Escape closes, focus comes back. */
export function Dialog({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** For what is looked at rather than filled. */
  wide?: boolean;
}) {
  const box = useRef<HTMLDialogElement>(null);
  // Closed while it is still in the page: only then does the browser give the focus back.
  useLayoutEffect(() => {
    const opened = box.current!;
    opened.showModal();
    // The browser would choose the closing button: what is to be filled comes first.
    opened.querySelector<HTMLElement>('input, textarea, select, [data-first]')?.focus();
    return () => opened.close();
  }, []);
  const id = useId();
  return (
    <dialog
      ref={box}
      className={wide ? 'broad' : undefined}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === box.current && onClose()}
    >
      <div className="dlg">
        <header>
          <h2 id={id}>{title}</h2>
          <IconButton icon="x" name={t('close')} onClick={onClose} />
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Asks before something that cannot be taken back. */
export function Sure({
  title,
  text,
  action,
  onYes,
  onClose,
}: {
  title: string;
  text: string;
  action: string;
  onYes(): void;
  onClose(): void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="row">
        <Button
          kind="pri"
          onClick={() => {
            onYes();
            onClose();
          }}
        >
          {action}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </div>
    </Dialog>
  );
}

/** Shown once, to be copied. */
export function CopyLine({ value, name }: { value: string; name: string }) {
  const [done, setDone] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="copy">
      <textarea
        ref={input}
        className="inp"
        readOnly
        rows={value.split('\n').length}
        value={value}
        aria-label={name}
        onFocus={(e) => e.target.select()}
      />
      <Button
        icon={done ? 'check' : 'copy'}
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => setDone(true),
            // Refused by the browser: selected, ready for the keyboard.
            () => input.current?.select(),
          )
        }
      >
        {done ? t('copied') : t('copy')}
      </Button>
    </div>
  );
}

/** Copies a text, and says it did. */
export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      small
      className="cpy"
      icon={done ? 'check' : 'copy'}
      name={t(done ? 'copied' : 'copy')}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          },
          () => {},
        )
      }
    />
  );
}
