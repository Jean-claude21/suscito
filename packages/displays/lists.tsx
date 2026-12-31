import type { Field } from '@kete/base';
import { FileIcon, Icon } from '@kete/ui';
import { type ReactNode, useState } from 'react';
import { Card } from './card.tsx';
import { type Draw, held, named, type Row, TITLE } from './draw.ts';

export interface Order {
  by: string;
  down: boolean;
}
/** Whether records can be put in the order of this field. */
export const sorts = (f: Field) =>
  !['link', 'file', 'who', 'lines'].includes(f.kind) &&
  !('multiple' in f && f.multiple) &&
  !(f.kind === 'text' && f.long);

/** Every record on its line. */
export function Table({
  name,
  fields,
  rows,
  draw,
  order,
  onOrder,
  onOpen,
  opened,
}: {
  name: string;
  /** The title first, whatever is chosen. */
  fields: Field[];
  rows: Row[];
  draw: Draw;
  order?: Order | undefined;
  onOrder?: ((next: Order) => void) | undefined;
  onOpen(id: string): void;
  opened?: string | undefined;
}) {
  return (
    <div className="tw" tabIndex={0} role="region" aria-label={name}>
      <table>
        <thead>
          <tr>
            {fields.map((f) => {
              const by = order?.by === f.key;
              return (
                <th
                  key={f.key}
                  className={isNumber(f) ? 'vw-n' : ''}
                  aria-sort={by ? (order.down ? 'descending' : 'ascending') : undefined}
                >
                  {onOrder && sorts(f) ? (
                    <button
                      type="button"
                      onClick={() => onOrder({ by: f.key, down: by && !order.down })}
                    >
                      {f.label}
                      {by && <Icon name={order.down ? 'down' : 'up'} size={12} />}
                    </button>
                  ) : (
                    f.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} {...named(r)} className={r.id === opened ? 'on' : ''}>
              {fields.map((f) => {
                const value = held(r, f);
                return (
                  <td key={f.key} className={isNumber(f) ? 'vw-n' : ''}>
                    {f.key === TITLE ? (
                      <button type="button" className="lnk" onClick={() => onOpen(r.id)}>
                        {r.title}
                      </button>
                    ) : (
                      value !== undefined && draw.value(f, value)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** One under the other, to look for and open. What counts most of each stands at its end. */
export function Lines({
  name,
  under,
  end,
  rows,
  draw,
  onOpen,
  opened,
}: {
  name: string;
  /** What says a little more, under the title. */
  under: Field[];
  /** An amount, a step: at the end of the line. */
  end: Field[];
  rows: Row[];
  draw: Draw;
  onOpen(id: string): void;
  opened?: string | undefined;
}) {
  const said = (r: Row, fields: Field[]) =>
    fields.flatMap((f) => {
      const value = held(r, f);
      if (value === undefined) return [];
      return (
        <span key={f.key}>
          {f.kind === 'number' && `${f.label} `}
          {draw.value(f, value)}
        </span>
      );
    });
  return (
    <ul className="vw-lines" aria-label={name}>
      {rows.map((r) => (
        <li key={r.id} {...named(r)} className={r.id === opened ? 'on' : ''}>
          <span>
            <button
              type="button"
              aria-current={r.id === opened ? 'true' : undefined}
              onClick={() => onOpen(r.id)}
            >
              {r.title}
            </button>
            <span className="vw-under">{said(r, under)}</span>
          </span>
          <span className="vw-end">{said(r, end)}</span>
        </li>
      ))}
    </ul>
  );
}

const isNumber = (f: Field) => f.kind === 'number' || f.kind === 'money';

/** The pictures of the records; one without any still has its place. */
export function Gallery({
  rows,
  cover,
  fields,
  draw,
  onOpen,
}: {
  rows: Row[];
  cover: Field | undefined;
  fields: Field[];
  draw: Draw;
  onOpen(id: string): void;
}) {
  return (
    <div className="vw-gal">
      {rows.map((r) => {
        const file = cover && [held(r, cover) ?? []].flat()[0];
        return (
          <Card
            key={r.id}
            row={r}
            fields={fields.filter((f) => f !== cover)}
            draw={draw}
            onOpen={onOpen}
            head={
              cover && (
                <Cover
                  key={String(file)}
                  src={typeof file === 'string' ? draw.picture(file) : undefined}
                  onOpen={() => onOpen(r.id)}
                />
              )
            }
          />
        );
      })}
    </div>
  );
}
/** The title below says the same and opens the same: this one is only for the eyes. */
function Cover({ src, onOpen }: { src: string | undefined; onOpen(): void }): ReactNode {
  const [bad, setBad] = useState(false);
  return (
    <span className="vw-cov" aria-hidden="true" onClick={onOpen}>
      {src && !bad ? (
        <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} />
      ) : src ? (
        <FileIcon file={{ type: 'application/octet-stream' }} size={26} />
      ) : (
        <Icon name="image" size={22} />
      )}
    </span>
  );
}
