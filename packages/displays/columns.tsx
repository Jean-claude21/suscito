import type { Field } from '@kete/base';
import { Button } from '@kete/ui';
import { createContext, type ReactNode, use } from 'react';
import { Card, Move } from './card.tsx';
import type { Draw, Row } from './draw.ts';
import { useDrag } from './drag.ts';
import { t } from './texts.ts';

/** `key`: the value that makes the column. Empty: nothing is filled. */
export interface ColumnHead {
  key: string;
  label: string;
  face?: ReactNode;
}
const Board = createContext<{
  columns: ColumnHead[];
  drag: ReturnType<typeof useDrag>;
  onMove?: ((id: string, to: string) => void) | undefined;
} | null>(null);

/** One column for each value. What is in each is given by its `Column`. */
export function Columns({
  name,
  columns,
  onMove,
  children,
}: {
  name: string;
  columns: ColumnHead[];
  /** Without it, nothing moves. */
  onMove?: ((id: string, to: string) => void) | undefined;
  children: ReactNode;
}) {
  const drag = useDrag((id, to) => onMove?.(id, to));
  return (
    <Board value={{ columns, drag, onMove }}>
      <div className={`vw-cols ${drag.moving ? 'moving' : ''}`} role="group" aria-label={name}>
        {children}
      </div>
    </Board>
  );
}

export function Column({
  head,
  count,
  rows,
  fields,
  draw,
  onOpen,
  more,
}: {
  head: ColumnHead;
  /** All of them, those not read yet included. */
  count: number;
  rows: Row[];
  fields: Field[];
  draw: Draw;
  onOpen(id: string): void;
  more?: { busy: boolean; go(): void } | undefined;
}) {
  const { columns, drag, onMove } = use(Board)!;
  return (
    <section
      className={`vw-col ${drag.moving && drag.moving.over === head.key ? 'over' : ''}`}
      data-drop={head.key}
      aria-label={head.label}
    >
      <header>
        {head.face}
        <h3>{head.label}</h3>
        <span className="num">{count}</span>
      </header>
      <div className="vw-stack">
        {rows.map((r) => (
          <Card
            key={r.id}
            row={r}
            fields={fields}
            draw={draw}
            onOpen={onOpen}
            carried={drag.moving?.id === r.id}
            onGrab={onMove && drag.begin}
            move={
              onMove && (
                <Move
                  name={t('move', { name: r.title })}
                  value={head.key}
                  options={columns.map((c) => [c.key, c.label])}
                  onMove={(to) => onMove(r.id, to)}
                />
              )
            }
          />
        ))}
        {!rows.length && <p className="vw-no">{t('drop_none')}</p>}
        {more && (
          <Button kind="gh" busy={more.busy} onClick={more.go}>
            {t('more', { n: count - rows.length })}
          </Button>
        )}
      </div>
    </section>
  );
}
