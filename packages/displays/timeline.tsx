import type { Field } from '@kete/base';
import { addDays, addMonths, daysBetween, sayDay, today } from './days.ts';
import { held, type Row } from './draw.ts';
import { t } from './texts.ts';

/** Months shown at once. */
export const SPAN = 3;

/** What lasts, on a line of time: three months from the one given. */
export function Timeline({
  name,
  month,
  start,
  end,
  rows,
  onOpen,
}: {
  name: string;
  month: string;
  start: Field;
  /** Without an end, a day. */
  end: Field | undefined;
  rows: Row[];
  onOpen(id: string): void;
}) {
  const from = `${month.slice(0, 7)}-01`;
  const months = Array.from({ length: SPAN }, (_, i) => addMonths(from, i));
  const until = addDays(addMonths(from, SPAN), -1);
  const length = daysBetween(from, until) + 1;
  const place = (day: string) => (daysBetween(from, day) / length) * 100;
  const lines = rows
    .flatMap((r) => {
      const a = String(held(r, start) ?? '').slice(0, 10);
      const given = end && String(held(r, end) ?? '').slice(0, 10);
      // An end written before the beginning: the beginning is what is sure.
      const b = given && given >= a ? given : a;
      return a && a <= until && b >= from ? [{ r, a, b }] : [];
    })
    .sort((x, y) => x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
  const now = today();
  const say = (day: string) => sayDay(day, { day: 'numeric', month: 'short' });
  return (
    <div className="vw-tl" role="region" aria-label={name} tabIndex={0}>
      <div className="vw-tl-in">
        <div className="vw-tl-h" aria-hidden="true">
          {months.map((m) => (
            <span key={m} style={{ left: `${place(m)}%` }}>
              {sayDay(m, { month: 'long', year: 'numeric' })}
            </span>
          ))}
        </div>
        <ul>
          {months.slice(1).map((m) => (
            <li key={m} aria-hidden="true" className="vw-rule" style={{ left: `${place(m)}%` }} />
          ))}
          {now >= from && now <= until && (
            <li
              aria-hidden="true"
              className="vw-rule now"
              style={{ left: `${place(now) + 50 / length}%` }}
            />
          )}
          {lines.map(({ r, a, b }) => {
            const left = place(a < from ? from : a);
            const right = place(addDays(b > until ? until : b, 1));
            const when = a === b ? say(a) : t('from_to', { from: say(a), to: say(b) });
            return (
              <li key={r.id} className="vw-line">
                <button
                  type="button"
                  className={`${a < from ? 'cut-a' : ''} ${b > until ? 'cut-b' : ''}`}
                  // Near the end, the name goes to the left of the bar: it never leaves the frame.
                  style={
                    left > 62
                      ? { right: `${100 - right}%`, flexDirection: 'row-reverse' }
                      : { left: `${left}%` }
                  }
                  title={when}
                  onClick={() => onOpen(r.id)}
                >
                  <i style={{ width: `calc(var(--vw-w) * ${(right - left) / 100})` }} />
                  <span>
                    {r.title}
                    <small>{when}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {!lines.length && <p className="vw-no">{t('nothing')}</p>}
    </div>
  );
}
