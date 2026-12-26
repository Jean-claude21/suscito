import { type PointerEvent, useEffect, useRef, useState } from 'react';

const FAR = 6;
const HELD = 320;

/**
 * Carries something to a place marked `data-drop`, with the mouse, or after a long press on a touch
 * screen, where a short one goes on scrolling. The page scrolls near its edges. Whoever does not drag
 * has a menu: see `Move`.
 */
export function useDrag(onDrop: (id: string, place: string) => void) {
  const [moving, setMoving] = useState<{ id: string; over: string | null } | null>(null);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);

  function begin(e: PointerEvent<HTMLElement>, id: string) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('select, input, .mvt')) return;
    const card = e.currentTarget;
    const touch = e.pointerType !== 'mouse';
    const start = { x: e.clientX, y: e.clientY };
    const box = card.getBoundingClientRect();
    let ghost: HTMLElement | undefined;
    let over: string | null = null;
    let now = start;
    let frame = 0;

    const lift = () => {
      ghost = card.cloneNode(true) as HTMLElement;
      ghost.className += ' vw-ghost';
      ghost.style.width = `${box.width}px`;
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      follow();
      setMoving({ id, over: null });
      frame = requestAnimationFrame(scroll);
    };
    const follow = () => {
      ghost!.style.transform = `translate(${box.left + now.x - start.x}px, ${box.top + now.y - start.y}px)`;
      const place = document.elementFromPoint(now.x, now.y)?.closest<HTMLElement>('[data-drop]')
        ?.dataset.drop;
      if ((place ?? null) === over) return;
      over = place ?? null;
      setMoving({ id, over });
    };
    /** Near an edge of what holds it, or past it, what is hidden comes. */
    const scroll = () => {
      const was: [Element, number, number][] = [];
      for (let e = card.parentElement; e; e = e.parentElement) {
        was.push([e, e.scrollLeft, e.scrollTop]);
        const r = e.getBoundingClientRect();
        const push = (v: number, from: number, to: number) =>
          v < from + 44 ? -9 : v > to - 44 ? 9 : 0;
        const { overflowX, overflowY } = getComputedStyle(e);
        if (e.scrollWidth > e.clientWidth && /auto|scroll/.test(overflowX))
          e.scrollLeft += push(now.x, r.left, r.right);
        if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(overflowY))
          e.scrollTop += push(now.y, r.top, r.bottom);
      }
      // Another place came under the hand, that did not move.
      if (was.some(([e, x, y]) => e.scrollLeft !== x || e.scrollTop !== y)) follow();
      frame = requestAnimationFrame(scroll);
    };
    const move = (e: globalThis.PointerEvent) => {
      now = { x: e.clientX, y: e.clientY };
      if (ghost) return follow();
      if (Math.hypot(now.x - start.x, now.y - start.y) < FAR) return;
      if (touch) end();
      else lift();
    };
    const still = (e: TouchEvent) => ghost && e.preventDefault();
    const end = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      ghost?.remove();
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', drop);
      removeEventListener('pointercancel', end);
      removeEventListener('touchmove', still);
      removeEventListener('keydown', escape);
      stop.current = undefined;
      setMoving(null);
    };
    const drop = () => {
      const carried = !!ghost;
      const place = over;
      end();
      if (!carried) return;
      // Letting go is not a click on what was carried.
      const quiet = (e: Event) => (e.preventDefault(), e.stopPropagation());
      addEventListener('click', quiet, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', quiet, { capture: true }));
      if (place !== null) onDrop(id, place);
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && end();
    const timer = touch ? setTimeout(lift, HELD) : undefined;
    addEventListener('pointermove', move);
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', end);
    addEventListener('touchmove', still, { passive: false });
    addEventListener('keydown', escape);
    stop.current = end;
  }
  return { moving, begin };
}
