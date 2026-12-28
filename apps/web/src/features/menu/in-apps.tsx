import { Empty } from '@kete/ui';
import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useBoards, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { ModelForm } from '../base/index.ts';
import { BoardForm } from '../views/index.ts';
import { Line, Set, useOn } from './line.tsx';
import { type MenuApp, type Row, useMenu, useRows } from './pins.ts';
import { narrow, useHere } from './places.ts';
import { Add } from './second-bar.tsx';

/** What one works with: each application with its pages, then what belongs to none. */
export function InApps() {
  const { id: company, mayManage, mayWork } = useCompany();
  const { data: models = [] } = useModels();
  const { data: boards = [] } = useBoards();
  const { seesCases } = useMay();
  const apps = useMenu()?.apps ?? [];
  const rows = useRows();
  const [making, make] = useState<'model' | 'board' | null>(null);
  const go = useNavigate();
  const { page, which } = useHere();
  const free = (kind: 'models' | 'boards', all: { id: string }[]) =>
    all.filter((one) => !apps.some((app) => app[kind].includes(one.id)));
  const alone = {
    boards: free('boards', boards).flatMap((b) => rows.board(b.id) ?? []),
    models: free('models', models).flatMap((m) => rows.model(m.id) ?? []),
  };
  const at = `/c/${company}`;
  const row = (icon: 'folder' | 'map', name: string, to: string): Row => ({
    name,
    face: { icon },
    to: at + to,
  });
  return (
    <div className="in2">
      {apps.length > 0 && (
        <Set>
          {apps.map((app) => (
            <App key={app.id} app={app} />
          ))}
        </Set>
      )}
      {(alone.boards.length > 0 || mayWork) && (
        <Set
          title={t('nav_boards')}
          add={mayWork && <Add name={t('new_board')} onClick={() => make('board')} />}
        >
          {alone.boards.map((r) => (
            <Line key={r.to} row={r} star />
          ))}
        </Set>
      )}
      {(alone.models.length > 0 || mayManage) && (
        <Set
          title={t('data_tables')}
          add={mayManage && <Add name={t('new_model')} onClick={() => make('model')} />}
        >
          {alone.models.map((r) => (
            <Line key={r.to} row={r} star />
          ))}
          {models.length > 0 && (
            <Line row={row('map', t('base_diagram'), '/base/diagram')} on={which === 'diagram'} />
          )}
        </Set>
      )}
      {seesCases && (
        <Set title={t('follow_up')}>
          <Line row={row('folder', t('nav_cases'), '/cases')} on={page === 'cases'} />
        </Set>
      )}
      {making === 'model' && <ModelForm onClose={() => make(null)} />}
      {making === 'board' && (
        <BoardForm
          onClose={() => make(null)}
          onDone={(b) =>
            void go({ to: '/c/$company/boards/$board', params: { company, board: b.id } })
          }
        />
      )}
    </div>
  );
}

/** An application: its pages show while one is in it. */
function App({ app }: { app: MenuApp }) {
  const rows = useRows();
  const here = useOn();
  const pages = [
    ...app.boards.map((id) => rows.board(id)),
    ...app.models.map((id) => rows.model(id)),
  ].filter((r): r is Row => !!r);
  if (!pages[0]) return null;
  const open = pages.some((r) => here(r.to));
  return (
    <>
      <Line row={{ name: app.name, face: { icon: 'box' }, to: pages[0].to }} on={false} />
      {open && (
        <div className="under">
          {pages.map((r) => (
            <Line key={r.to} row={r} star />
          ))}
        </div>
      )}
    </>
  );
}

/** The place itself: on a phone its list is enough, elsewhere its first page opens. */
export function Apps() {
  const { id: company, mayManage } = useCompany();
  const menu = useMenu();
  const { data: boards } = useBoards();
  const { data: models } = useModels();
  const { seesCases } = useMay();
  if (narrow() || !menu || !boards || !models) return null;
  const board = menu.apps[0]?.boards[0] ?? boards[0]?.id;
  if (board) return <Navigate to="/c/$company/boards/$board" params={{ company, board }} replace />;
  const model = menu.apps[0]?.models[0] ?? models[0]?.id;
  if (model) return <Navigate to="/c/$company/base/$model" params={{ company, model }} replace />;
  return (
    <Empty>
      <p>{t('no_app_yet')}</p>
      {mayManage ? (
        <Link
          className="btn pri"
          to="/c/$company/administration"
          params={{ company }}
          search={{ show: 'apps' }}
        >
          {t('install_one')}
        </Link>
      ) : (
        seesCases && (
          <Link className="btn" to="/c/$company/cases" params={{ company }}>
            {t('nav_cases')}
          </Link>
        )
      )}
    </Empty>
  );
}
