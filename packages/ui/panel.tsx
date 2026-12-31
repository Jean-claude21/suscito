import { type ReactNode, useEffect, useId, useRef } from 'react';
import { IconButton } from './kit.tsx';
import { t } from './texts.ts';

/**
 * What stands beside the page, and over it on a small screen: there, it takes the keyboard, and
 * Escape closes it.
 */
export function Panel<K extends string>({
  title,
  tabs,
  tab,
  onTab,
  onClose,
  whole,
  face,
  acts,
  className = '',
  children,
}: {
  title: string;
  /** Before the title: who it is. */
  face?: ReactNode;
  /** Beside what closes it. */
  acts?: ReactNode;
  className?: string;
  /** Several subjects in one place: their names stand where the title is. */
  tabs?: readonly (readonly [K, string])[];
  tab?: K;
  onTab?(tab: K): void;
  onClose(): void;
  /** What is in it fills it, and scrolls by itself. */
  whole?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const id = useId();
  useEffect(() => {
    if (getComputedStyle(box.current!).position === 'fixed') box.current!.focus();
  }, []);
  return (
    <aside
      ref={box}
      className={`pan ${className}`}
      tabIndex={-1}
      aria-labelledby={id}
      onKeyDown={(e) => {
        // Neither a window opened from here, nor words being written, are left by accident.
        if (e.key !== 'Escape' || (e.target as HTMLElement).closest('dialog')) return;
        if (e.target instanceof HTMLTextAreaElement && e.target.value) return;
        onClose();
      }}
    >
      <header>
        {face}
        <h2 id={id} className={tabs ? 'sr' : ''}>
          {title}
        </h2>
        {tabs && (
          <div className="tabl" role="group" aria-labelledby={id}>
            {tabs.map(([key, name]) => (
              <button
                key={key}
                type="button"
                className={key === tab ? 'on' : ''}
                aria-pressed={key === tab}
                onClick={() => onTab?.(key)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {acts}
        <IconButton icon="x" name={t('close')} onClick={onClose} />
      </header>
      <div className={whole ? 'pan-all' : 'pan-in'}>{children}</div>
    </aside>
  );
}

/** One subject among others: its title, how many, what one can add. */
export function Part({
  title,
  count,
  action,
  level = 'h3',
  children,
}: {
  title: string;
  count?: number | undefined;
  action?: ReactNode;
  level?: 'h2' | 'h3';
  children: ReactNode;
}) {
  const Title = level;
  return (
    <section className="part">
      <header>
        <Title>
          {title}
          {!!count && <span className="num">{count}</span>}
        </Title>
        {action}
      </header>
      {children}
    </section>
  );
}
