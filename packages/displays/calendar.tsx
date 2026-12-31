import type { Field } from '@kete/base';
import { Button, IconButton } from '@kete/ui';
import { useState } from 'react';
import { addMonths, sayDay, today, weeksOf } from './days.ts';
import { type Draw, held, type Row } from './draw.ts';
import { useDrag } from './drag.ts';
import { Facts } from './card.tsx';
import { t } from './texts.ts';

/** A day shows this many; the others are one gesture away. */
const FEW = 3;

/** Going through time: before, now, after. `at` is any day of the month shown. */
export function Months({ at, onGo }: { at: string; onGo(month: string): void }) {
  return (
    <div className="vw-time">
      <IconButton icon="left" name={t('before')} onClick={() => onGo(addMonths(at, -1))} />
      <h2>{sayDay(at, { month: 'long', year: 'numeric' })}</h2>
      <IconButton icon="right" name={t('after')} onClick={() => onGo(addMonths(at, 1))} />
      <Button onClick={() => onGo(today())}>{t('today')}</Button>
    </div>
  );
}

/** A month, its records on their day. On a phone, only the days that hold something, one under the other. */
export function Calendar({
  month,
  field,
  rows,
  fields,
  draw,
  onOpen,
  onMove,
}: {
  month: string;
  /** The date that places them. */
  field: Field;
  rows: Row[];
  fields: Field[];
  draw: Draw;
  onOpen(id: string): void;
  onMove?: ((id: string, day: string) => void) | undefined;
}) {
  const drag = useDrag((id, day) => onMove?.(id, day));
  const [whole, setWhole] = useState<string | null>(null);
  const weeks = weeksOf(month);
  const now = today();
  const byDay = new Map<string, Row[]>();
  for (const r of rows) {
    const day = String(held(r, field) ?? '').slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  const hour = (r: Row) => String(held(r, field)).slice(11);
  return (
    <div className="vw-cal">
      <div className="vw-week vw-names" aria-hidden="true">
        {weeks[0]!.map((day) => (
          <span key={day}>{sayDay(day, { weekday: 'short' })}</span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="vw-week">
          {week.map((day) => {
            const all = byDay.get(day) ?? [];
            const some = whole === day ? all : all.slice(0, FEW);
            return (
              <section
                key={day}
                className={[
                  'vw-day',
                  day.slice(0, 7) !== month.slice(0, 7) && 'out',
                  day === now && 'now',
                  !all.length && 'bare',
                  drag.moving?.over === day && 'over',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-drop={day}
                aria-label={t('of_day', {
                  day: sayDay(day, { weekday: 'long', day: 'numeric', month: 'long' }),
                  n: all.length,
                })}
              >
                <header>
                  <span className="vw-long">
                    {sayDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </span>
                  <b>{sayDay(day, { day: 'numeric' })}</b>
                </header>
                {some.map((r) => (
                  <div
                    key={r.id}
                    className={`vw-ev ${onMove ? 'may' : ''} ${drag.moving?.id === r.id ? 'gone' : ''}`}
                    onPointerDown={onMove && ((e) => drag.begin(e, r.id))}
                    onContextMenu={(e) =>
                      matchMedia('(pointer: coarse)').matches && e.preventDefault()
                    }
                  >
                    <button type="button" className="vw-open" onClick={() => onOpen(r.id)}>
                      {hour(r) && <time>{hour(r)}</time>}
                      {r.title}
                    </button>
                    {onMove && (
                      <input
                        type="date"
                        className="mvt"
                        aria-label={t('move_to_day', { name: r.title })}
                        title={t('move_to_day', { name: r.title })}
                        value={day}
                        onChange={(e) => e.target.value && onMove(r.id, e.target.value)}
                      />
                    )}
                    <Facts row={r} fields={fields.filter((f) => f !== field)} draw={draw} />
                  </div>
                ))}
                {all.length > FEW && (
                  <button
                    type="button"
                    className="lnk"
                    onClick={() => setWhole(whole === day ? null : day)}
                  >
                    {whole === day ? t('less') : t('more', { n: all.length - FEW })}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      ))}
      {![...byDay.keys()].some((d) => d.slice(0, 7) === month.slice(0, 7)) && (
        <p className="vw-no vw-long">{t('nothing')}</p>
      )}
    </div>
  );
}
