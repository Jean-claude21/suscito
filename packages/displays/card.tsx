import type { Field } from '@kete/base';
import { Icon } from '@kete/ui';
import type { PointerEvent, ReactNode } from 'react';
import { type Draw, held, named, type Row, TITLE } from './draw.ts';

/** What is shown of a record in little: its name, then what was chosen, when it is filled. */
export function Facts({ row, fields, draw }: { row: Row; fields: Field[]; draw: Draw }) {
  const some = fields.filter((f) => f.key !== TITLE && held(row, f) !== undefined);
  if (!some.length) return null;
  return (
    <dl className="vw-facts">
      {some.map((f) => (
        <div key={f.key}>
          <dt className="sr">{f.label}</dt>
          <dd title={f.label}>{draw.value(f, held(row, f)!)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A record one opens, and carries when it may move. */
export function Card({
  row,
  fields,
  draw,
  onOpen,
  onGrab,
  carried,
  move,
  head,
}: {
  row: Row;
  fields: Field[];
  draw: Draw;
  onOpen(id: string): void;
  onGrab?: ((e: PointerEvent<HTMLElement>, id: string) => void) | undefined;
  carried?: boolean;
  /** The same move, without carrying. */
  move?: ReactNode;
  head?: ReactNode;
}) {
  return (
    <article
      {...named(row)}
      className={`vw-card ${onGrab ? 'may' : ''} ${carried ? 'gone' : ''}`}
      onPointerDown={onGrab && ((e) => onGrab(e, row.id))}
      // The menu of a long press would take the place of the move.
      onContextMenu={
        onGrab && ((e) => matchMedia('(pointer: coarse)').matches && e.preventDefault())
      }
    >
      {head}
      <div className="vw-t">
        <button type="button" className="vw-open" onClick={() => onOpen(row.id)}>
          {row.title}
        </button>
        {move}
      </div>
      <Facts row={row} fields={fields} draw={draw} />
    </article>
  );
}

/** The menu that moves: the browser's own, that every hand and every screen reader knows. */
export const Move = ({
  name,
  value,
  options,
  onMove,
}: {
  name: string;
  value: string;
  options: [string, string][];
  onMove(to: string): void;
}) => (
  <span className="mvt">
    <Icon name="arrow" size={14} />
    <select aria-label={name} title={name} value={value} onChange={(e) => onMove(e.target.value)}>
      {options.map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  </span>
);
