import { Icon, type IconName } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCompany, useRequests } from '../../shared/api.ts';
import { useMenu } from '../../shared/apps.ts';
import { type Key, t } from '../../i18n/index.ts';
import { Mark } from '../../shared/mark.tsx';
import { useUnread } from '../../shared/talks.tsx';
import { useBetsWaiting, useSaid } from '../goals/index.ts';
import { useLettersToRead } from '../messages/index.ts';
import { Line } from './line.tsx';
import { useRows } from './pins.ts';
import { lastIn, type Place, useHere } from './places.ts';

const PLACES = [
  ['today', 'home', 'nav_today'],
  ['talks', 'chat', 'nav_talks'],
  ['apps', 'box', 'nav_apps'],
  ['company', 'map', 'nav_company'],
  ['administration', 'shield', 'nav_administration'],
] as const satisfies (readonly [Place, IconName, Key])[];

/** The places open to them, and what waits in each. */
export function usePlaces() {
  const { mayManage, me } = useCompany();
  const { data: requests } = useRequests();
  const unread = useUnread();
  const letters = useLettersToRead();
  const waiting =
    (requests?.filter((r) => r.person === me.id).length ?? 0) + useSaid() + useBetsWaiting().length;
  const there: Partial<Record<Place, boolean>> = {
    administration: mayManage,
  };
  const count: Partial<Record<Place, [number, string]>> = {
    today: [waiting, t('n_decisions', { n: waiting })],
    talks: [
      unread.talks + letters,
      [
        unread.talks && t('n_talks_unread', { n: unread.talks }),
        letters && t('n_letters_to_read', { n: letters }),
      ]
        .filter(Boolean)
        .join(', '),
    ],
  };
  return PLACES.filter(([place]) => there[place] !== false).map(([place, icon, key]) => ({
    place,
    icon,
    name: t(key),
    count: count[place],
  }));
}
type Shown = ReturnType<typeof usePlaces>[number];

/** To the page last seen there; from the place itself, to its beginning. */
export function PlaceLink({ of, big }: { of: Shown; big?: boolean }) {
  const { id: company } = useCompany();
  const { place } = useHere();
  const [n, said] = of.count ?? [0, ''];
  const on = place === of.place;
  // The applications are a list one goes through: what one opens often is pinned.
  const last = big || on || of.place === 'apps' ? undefined : lastIn(company, of.place);
  return (
    <Link
      className={`${big ? '' : 'nv '}${on ? 'on' : ''}`}
      to={(last ? last.to : `/c/${company}/${of.place}`) as '/'}
      search={(last?.search ?? {}) as never}
      aria-current={on ? 'page' : undefined}
    >
      <Icon name={of.icon} size={big ? 19 : 16} />
      <span>{big && of.place === 'administration' ? t('admin_short') : of.name}</span>
      {n > 0 && <em aria-label={said}>{n}</em>}
    </Link>
  );
}

/** Where one is: four places, what one keeps at hand, and the settings apart. Nothing else. */
export function FirstBar() {
  const { id: company, name } = useCompany();
  const places = usePlaces();
  const menu = useMenu();
  const rows = useRows();
  const pinned = menu ? rows.pinned(menu) : [];
  const links = (low: boolean): ReactNode =>
    places
      .filter((p) => (p.place === 'administration') === low)
      .map((p) => <PlaceLink key={p.place} of={p} />);
  return (
    <aside id="side">
      <div className="brand">
        <Link to="/c/$company/today" params={{ company }} aria-label={`${name}, ${t('home')}`}>
          <Mark />
          <b>{name}</b>
        </Link>
        <Link className="ib sm" to="/start" aria-label={t('your_companies')}>
          <Icon name="down" size={14} />
        </Link>
      </div>
      <nav aria-label={t('main_menu')}>{links(false)}</nav>
      {pinned.length > 0 && (
        <nav className="pins" aria-labelledby="pinned">
          <h2 className="sh" id="pinned">
            {t('pinned')}
          </h2>
          {pinned.map((row) => (
            <Line key={row.to} row={row} size={18} />
          ))}
        </nav>
      )}
      {places.some((p) => p.place === 'administration') && (
        <nav className="low" aria-label={t('settings')}>
          {links(true)}
        </nav>
      )}
    </aside>
  );
}

/** The same places, under the thumb. */
export const Dock = () => (
  <nav id="dock" aria-label={t('main_menu')}>
    {usePlaces().map((p) => (
      <PlaceLink key={p.place} of={p} big />
    ))}
  </nav>
);
