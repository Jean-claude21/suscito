import { Icon } from '@kete/ui';
import { Link, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTalkAs } from '../../shared/talks.tsx';
import { Face } from '../../shared/team.tsx';
import { useMenu } from '../../shared/apps.ts';
import { type Row, usePin } from './pins.ts';

function RowFace({ face, size }: { face: Row['face']; size: number }) {
  const as = useTalkAs();
  if ('icon' in face) return <Icon name={face.icon} />;
  if ('who' in face) return <Face who={face.who} size={size} />;
  return as(face.talk).face(size);
}
/** Whether the page shown is this one, or under it. */
export function useOn() {
  const at = useRouterState({ select: (s) => s.location.pathname });
  return (to: string) => at === to || at.startsWith(`${to}/`);
}

/** A line of a bar. In the second one, a star at its end keeps it in the first. */
export function Line({
  row,
  on,
  size = 22,
  star,
  children,
}: {
  row: Row;
  on?: boolean;
  size?: number;
  star?: boolean;
  /** At its end: what they do now, a lock. */
  children?: ReactNode;
}) {
  const here = useOn();
  const { seeing } = useCompany();
  const shown = on ?? here(row.to);
  const link = (
    <Link
      className={`nv ${shown ? 'on' : ''}`}
      to={row.to as '/'}
      search={(row.search ?? {}) as never}
      aria-current={shown ? 'page' : undefined}
    >
      <RowFace face={row.face} size={size} />
      <span>{row.name}</span>
      {row.waits && <b className="dotw" role="img" aria-label={t('waits_for_someone')} />}
      {row.n ? <em aria-label={t('n_unread', { n: row.n })}>{row.n}</em> : children}
    </Link>
  );
  if (!star || !row.pin || seeing) return link;
  return (
    <div className="rw">
      {link}
      <Star row={row} />
    </div>
  );
}

export function Star({ row }: { row: Row }) {
  const pins = useMenu()?.pins ?? [];
  const pin = usePin();
  const { kind, id } = row.pin!;
  const is = pins.some((p) => p.kind === kind && p.id === id);
  const name = t(is ? 'unpin' : 'pin', { name: row.name });
  return (
    <button
      type="button"
      className={`star ${is ? 'is' : ''}`}
      aria-pressed={is}
      aria-label={name}
      title={name}
      disabled={pin.isPending}
      onClick={() => pin.mutate({ kind, id, on: !is })}
    >
      <Icon name="star" size={14} />
    </button>
  );
}

/** Several lines under a name, with a way to add one. */
export const Set = ({
  title,
  add,
  children,
}: {
  title?: string;
  add?: ReactNode;
  children: ReactNode;
}) => (
  <section className="set">
    {title && (
      <h3 className="sh">
        {title}
        {add}
      </h3>
    )}
    {children}
  </section>
);

/** Adds one of what is listed under this name. */
export const Add = ({ name, onClick }: { name: string; onClick(): void }) => (
  <button type="button" className="ib sm" aria-label={name} title={name} onClick={onClick}>
    <Icon name="plus" size={14} />
  </button>
);
