// Showing instead of describing. While one chooses, nothing on the page opens and nothing changes.
import { Button, Icon } from '@kete/ui';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { marksHere, markAt, type Shown, shownBy } from '../../shared/pointing.ts';
import { t } from '../../i18n/index.ts';

const GIVEN = ['tabindex', 'role', 'aria-label'] as const;
/** Our own bar and what is beside go on answering. */
const isOurs = (e: Event) => e.target instanceof Element && !!e.target.closest('.ptbar, .askp');

export function Pointing({ onShow, onStop }: { onShow(what: Shown): void; onStop(): void }) {
  const say = useRef({ onShow, onStop });
  say.current = { onShow, onStop };
  useEffect(() => {
    const main = document.getElementById('main')!;
    const was = new Map<HTMLElement, (string | null)[]>();
    const mark = () => {
      for (const el of marksHere()) {
        if (was.has(el)) continue;
        const label = shownBy(el)?.label;
        if (!label) continue;
        was.set(
          el,
          GIVEN.map((a) => el.getAttribute(a)),
        );
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', t('show_named', { name: label }));
      }
    };
    const pick = (el: Element) => {
      const near = markAt(el);
      const shown = near && shownBy(near);
      if (shown) say.current.onShow(shown);
    };
    const hold = (e: Event) => {
      if (isOurs(e)) return;
      // A finger still scrolls the page.
      if (e.type !== 'pointerdown') e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click' && e.target instanceof Element && main.contains(e.target))
        pick(e.target);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return say.current.onStop();
      }
      if (isOurs(e) || !['Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.target instanceof HTMLElement && was.has(e.target)) pick(e.target);
    };
    document.body.classList.add('pointing');
    mark();
    // What arrives meanwhile may be shown too.
    const seen = new MutationObserver(mark);
    seen.observe(main, { childList: true, subtree: true });
    const TAKEN = ['click', 'pointerdown', 'mousedown', 'dblclick', 'contextmenu'];
    TAKEN.forEach((name) => document.addEventListener(name, hold, true));
    document.addEventListener('keydown', key, true);
    [...was.keys()][0]?.focus({ preventScroll: true });
    return () => {
      seen.disconnect();
      TAKEN.forEach((name) => document.removeEventListener(name, hold, true));
      document.removeEventListener('keydown', key, true);
      document.body.classList.remove('pointing');
      for (const [el, all] of was)
        GIVEN.forEach((a, i) =>
          all[i] === null ? el.removeAttribute(a) : el.setAttribute(a, all[i]!),
        );
      document.querySelector<HTMLElement>('.askp .cm-content, .askp textarea')?.focus();
    };
  }, []);
  return createPortal(
    <div className="ptbar" role="status">
      <Icon name="point" />
      <span>{t('touch_to_show')}</span>
      <Button onClick={onStop}>{t('stop_showing')}</Button>
    </div>,
    document.body,
  );
}
