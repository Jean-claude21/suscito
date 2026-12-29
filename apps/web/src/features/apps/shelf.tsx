// The applications: one line each, and the first thing that waits there. Nothing else.
import { Button, Icon, Loading, PageHead } from '@kete/ui';
import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useBoards, useCompany, useMembers } from '../../shared/api.ts';
import { iconOf, useAppHere, useOnlyApp, useOpenApps } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { AppStar, PinnedHere } from '../menu/index.ts';
import { BoardForm } from '../views/index.ts';
import { InTab } from './in-tab.tsx';
import { FirstWait, useWaits } from './waits.tsx';

export function Shelf() {
  const { id: company, mayManage } = useCompany();
  const apps = useOpenApps();
  const only = useOnlyApp();
  const alone = useAppHere().app;
  const waits = useWaits();
  if (!apps) return <Loading />;
  const at = alone ?? only;
  if (at) return <Navigate to="/c/$company/apps/$app" params={{ company, app: at.id }} replace />;
  return (
    <>
      <PageHead title={t('nav_apps')}>
        {mayManage && (
          <Link className="btn pri" to="/c/$company/apps/new" params={{ company }}>
            <Icon name="plus" size={15} />
            <span>{t('new_app')}</span>
          </Link>
        )}
      </PageHead>
      <div className="sc">
        {apps.length > 0 ? (
          <>
            <PinnedHere kinds={['app', 'page', 'board', 'model']} />
            <ul className="shelf">
              {apps.map((app) => (
                <li key={app.id} className="sha">
                  <Link
                    className="sha-a"
                    to="/c/$company/apps/$app"
                    params={{ company, app: app.id }}
                  >
                    <span className="bdg">
                      <Icon name={iconOf(app)} size={22} />
                    </span>
                    <span className="sha-t">
                      <b>{app.name}</b>
                      <i>{app.about}</i>
                    </span>
                  </Link>
                  <FirstWait asks={waits(app)} />
                  <span className="sha-e">
                    <AppStar app={app} />
                    <InTab app={app} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <None />
        )}
        <OwnBoards />
      </div>
    </>
  );
}

/** No application: what to do about it, for whoever manages or for whoever waits to be let in. */
function None() {
  const { id: company, mayManage, me } = useCompany();
  const { data: members = [] } = useMembers();
  const boss = members.find((m) => m.role === 'admin' && m.id !== me.id);
  return (
    <div className="empty big none1">
      <span className="bdg">
        <Icon name="box" size={20} />
      </span>
      <h2>{t(mayManage ? 'no_app_yet' : 'no_app_open')}</h2>
      <p className="tx">
        {mayManage
          ? t('no_app_yet_tip')
          : boss
            ? t('no_app_open_tip', { name: boss.name })
            : t('no_app_open_tip_none')}
      </p>
      {mayManage ? (
        <Link className="btn pri" to="/c/$company/apps/new" params={{ company }}>
          {t('new_app')}
        </Link>
      ) : (
        boss && (
          <Link
            className="btn"
            to="/c/$company/people/$person"
            params={{ company, person: boss.id }}
          >
            <Icon name="chat" size={15} />
            <span>{t('write_to', { name: boss.name.split(' ')[0]! })}</span>
          </Link>
        )
      )}
    </div>
  );
}

/** Those one made for oneself, or for a team: they belong to no application. */
function OwnBoards() {
  const { id: company, mayWork, mayManage, me } = useCompany();
  const { data: boards = [] } = useBoards();
  const apps = useOpenApps() ?? [];
  const [making, make] = useState(false);
  const go = useNavigate();
  const taken = apps.flatMap((a) => a.pages.map((p) => p.board));
  const own = boards.filter((b) => b.owner === me.id && !b.about && !taken.includes(b.id));
  // Whoever manages makes them where all the tables are.
  if (!own.length && (mayManage || !mayWork)) return null;
  return (
    <section className="own1">
      <h2>{t('your_boards')}</h2>
      {own.length > 0 && (
        <div className="lines1">
          {own.map((b) => (
            <Link
              key={b.id}
              className="ln1"
              to="/c/$company/boards/$board"
              params={{ company, board: b.id }}
            >
              <Icon name={b.private ? 'lock' : 'boards'} />
              <b>{b.name}</b>
              <Icon name="right" size={14} />
            </Link>
          ))}
        </div>
      )}
      {mayWork && (
        <Button kind="gh" icon="plus" onClick={() => make(true)}>
          {t('new_board')}
        </Button>
      )}
      {making && (
        <BoardForm
          board={{ name: '', tiles: [], about: null, private: true }}
          onClose={() => make(false)}
          onDone={(b) =>
            void go({ to: '/c/$company/boards/$board', params: { company, board: b.id } })
          }
        />
      )}
    </section>
  );
}
