import { Icon } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { InAdministration } from './in-administration.tsx';
import { InApps } from './in-apps.tsx';
import { InCompany } from './in-company.tsx';
import { InTalks } from './in-talks.tsx';
import { Line, Set } from './line.tsx';
import { type PinKind, useMenu, useRows } from './pins.ts';
import type { WithBar } from './places.ts';

const INSIDE = {
  talks: ['nav_talks', InTalks],
  apps: ['nav_apps', InApps],
  company: ['nav_company', InCompany],
  administration: ['nav_administration', InAdministration],
} as const;
const PINNED: Partial<Record<WithBar, PinKind[]>> = {
  talks: ['talk', 'agent', 'person', 'team'],
  apps: ['board', 'model'],
  company: ['project'],
};

/** What there is in the place one is in. */
export function SecondBar({ place }: { place: WithBar }) {
  const [title, Inside] = INSIDE[place];
  const menu = useMenu();
  const rows = useRows();
  const pinned = menu
    ? rows.pinned(menu).filter((row) => PINNED[place]?.includes(row.pin!.kind))
    : [];
  return (
    <nav id="second" aria-label={t(title)}>
      <h2>{t(title)}</h2>
      {/* The first bar of a phone has no room for them: they stand here. */}
      {pinned.length > 0 && (
        <div className="only-phone">
          <Set title={t('pinned')}>
            {pinned.map((row) => (
              <Line key={row.to} row={row} />
            ))}
          </Set>
        </div>
      )}
      <Inside />
    </nav>
  );
}

/** Adds one of what is listed under this name. */
export const Add = ({ name, onClick }: { name: string; onClick(): void }) => (
  <button type="button" className="ib sm" aria-label={name} title={name} onClick={onClick}>
    <Icon name="plus" size={14} />
  </button>
);
