import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';
import { IconButton } from './kit.tsx';
import { Icon, type IconName } from './icons.tsx';

export interface Choice {
  icon: IconName;
  text: string;
  onClick(): void;
  /** Cannot be taken back, or takes away. */
  grave?: boolean;
}

/** Several gestures behind one button. It opens over the page: nothing around can cut it. */
export function Menu({
  icon = 'more',
  face,
  name,
  small,
  choices,
}: {
  icon?: IconName;
  /** In the place of the icon: whom it is about. */
  face?: ReactNode;
  name: string;
  small?: boolean;
  choices: Choice[];
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  /** Beside its button, on the side where there is room. */
  const place = () => {
    const at = button.current!.getBoundingClientRect();
    const { style } = list.current!;
    const { clientWidth: wide, clientHeight: high } = document.documentElement;
    const [above, left] = [at.top > high / 2, at.left < wide / 2];
    style.top = above ? 'auto' : `${at.bottom + 4}px`;
    style.bottom = above ? `${high - at.top + 4}px` : 'auto';
    style.left = left ? `${at.left}px` : 'auto';
    style.right = left ? 'auto' : `${wide - at.right}px`;
  };
  const key = (e: KeyboardEvent) => {
    // The browser closes it; what is around stays open.
    if (e.key === 'Escape') return e.stopPropagation();
    const all = [...list.current!.querySelectorAll('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]!.focus();
  };
  return (
    <span ref={button} className="mnu-b">
      <IconButton
        small={!!small}
        icon={icon}
        face={face}
        name={name}
        className={open ? 'on' : ''}
        popoverTarget={id}
        aria-haspopup="menu"
        aria-expanded={open}
      />
      <div
        ref={list}
        id={id}
        popover="auto"
        role="menu"
        aria-label={name}
        className="mnu"
        onBeforeToggle={(e) => {
          if (e.newState !== 'open') return;
          place();
          setOpen(true);
        }}
        onToggle={(e) => {
          if (e.newState === 'open') list.current!.querySelector('button')?.focus();
          // Emptied once closed: the keyboard goes back to the button by itself.
          else setOpen(false);
        }}
        onKeyDown={key}
      >
        {open &&
          choices.map((c) => (
            <button
              key={c.text}
              type="button"
              role="menuitem"
              className={c.grave ? 'grave' : ''}
              onClick={() => {
                list.current!.hidePopover();
                c.onClick();
              }}
            >
              <Icon name={c.icon} size={15} />
              {c.text}
            </button>
          ))}
      </div>
    </span>
  );
}
