// The second bar of one application: its pages, or what sets it. Nothing else.
import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { useAlone } from '../../shared/alone.ts';
import { inMenu, type OpenApp, useAppHere, useMenu, useOnlyApp } from '../../shared/apps.ts';
import type { PinKind } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { InTab } from '../apps/index.ts';
import { SETUP } from '../setup/index.ts';
import { Line, Set, Star } from './line.tsx';
import { useRows } from './pins.ts';
import { useHere } from './places.ts';

export function AppBar() {
  const { id: company, mayManage } = useCompany();
  const { app, page, setting } = useAppHere();
  const rows = useRows();
  const only = useOnlyApp();
  const alone = useAlone(company);
  if (!app) return null;
  if (setting) return <SetupBar app={app} />;
  return (
    <nav id="second" aria-label={app.name}>
      {!only && !alone && (
        <Link
          className="up2"
          to="/c/$company/apps"
          params={{ company }}
          activeOptions={{ exact: true }}
        >
          <Icon name="left" size={13} />
          {t('nav_apps')}
        </Link>
      )}
      {!alone && (
        <header className="under2">
          <h2>{app.name}</h2>
          <InTab app={app} />
        </header>
      )}
      <div className="in2">
        <Set>
          {inMenu(app).map((p) => (
            <Line key={p.id} row={rows.page(app, p)} on={page?.id === p.id} star={!alone} />
          ))}
        </Set>
      </div>
      {mayManage && !alone && (
        <div className="foot2">
          <Line
            row={{
              name: t('configure'),
              face: { icon: 'sliders' },
              to: `/c/${company}/setup/${app.id}/pages`,
            }}
            on={false}
          />
        </div>
      )}
    </nav>
  );
}

function SetupBar({ app }: { app: OpenApp }) {
  const { id: company } = useCompany();
  const { pathname } = useHere();
  const what = pathname.split('/')[5];
  return (
    <nav id="second" aria-label={t('configure')}>
      <Link className="up2" to="/c/$company/apps/$app" params={{ company, app: app.id }}>
        <Icon name="left" size={13} />
        {app.name}
      </Link>
      <header className="under2">
        <h2>{t('configure')}</h2>
      </header>
      <div className="in2">
        <Set>
          {SETUP.map(([key, icon, name]) => (
            <Line
              key={key}
              row={{ name: t(name), face: { icon }, to: `/c/${company}/setup/${app.id}/${key}` }}
              on={(what === 'page' ? 'pages' : what) === key}
            />
          ))}
        </Set>
      </div>
    </nav>
  );
}

/** Keeps a whole application at hand. */
export function AppStar({ app }: { app: OpenApp }) {
  const { seeing } = useCompany();
  const rows = useRows();
  return seeing ? null : <Star row={rows.app(app)} />;
}

/** The first bar of a phone has no room for what one pinned: it stands at the top of its place. */
export function PinnedHere({ kinds }: { kinds: PinKind[] | undefined }) {
  const menu = useMenu();
  const rows = useRows();
  const pinned = menu ? rows.pinned(menu).filter((row) => kinds?.includes(row.pin!.kind)) : [];
  if (!pinned.length) return null;
  return (
    <div className="only-phone">
      <Set title={t('pinned')}>
        {pinned.map((row) => (
          <Line key={row.to} row={row} />
        ))}
      </Set>
    </div>
  );
}
