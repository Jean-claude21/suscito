import { useEffect, useRef } from 'react';
import { currentLocale } from '../../i18n/index.ts';
import { words } from './words.ts';

/** The way of one request. On a wide screen it moves with the page; elsewhere it is slid by hand. */
export function Path() {
  const w = words();
  const all = useRef<HTMLElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const locale = currentLocale();
  useEffect(() => {
    const [box, row] = [all.current!, track.current!];
    const moves = matchMedia(
      '(min-width: 901px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)',
    );
    let due = 0;
    const move = () => {
      due = 0;
      const on = moves.matches;
      box.classList.toggle('moves', on);
      if (!on) {
        row.style.transform = '';
        return;
      }
      const at = box.getBoundingClientRect();
      const part = Math.min(1, Math.max(0, -at.top / (at.height - innerHeight)));
      const rail = row.parentElement!;
      const pad = Number.parseFloat(getComputedStyle(rail).paddingLeft) * 2;
      const room = Math.max(0, row.scrollWidth + pad - rail.clientWidth);
      row.style.transform = `translate3d(${-room * part}px,0,0)`;
      box.style.setProperty('--part', String(part));
    };
    const soon = () => (due ||= requestAnimationFrame(move));
    move();
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(due);
      removeEventListener('scroll', soon);
      removeEventListener('resize', soon);
    };
  }, []);
  return (
    <section className="ld-path" ref={all}>
      <div className="ld-pin">
        <h2>{w.path}</h2>
        <div className="ld-rail" tabIndex={0} role="region" aria-label={w.path}>
          <ol ref={track}>
            {w.steps.map(([shot, name, what]) => (
              <li key={shot}>
                <picture>
                  <source
                    media="(max-width: 640px)"
                    srcSet={`/shots/${shot}-${locale}-phone.webp`}
                    width="780"
                    height="1120"
                  />
                  <img
                    src={`/shots/${shot}-${locale}.webp`}
                    alt=""
                    width="1480"
                    height="880"
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
                <h3>{name}</h3>
                <p>{what}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="ld-line" aria-hidden="true">
          <i />
        </div>
        <p className="ld-note">{w.path_note}</p>
      </div>
    </section>
  );
}
