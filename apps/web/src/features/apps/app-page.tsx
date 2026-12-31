// An application open: one page of it, for what this page is for.
import { Button, Empty, Icon, Loading, PageHead, Problem } from '@kete/ui';
import { Link, Navigate, useNavigate, useParams } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError, useBoards, useCompany, useModels, useViews } from '../../shared/api.ts';
import { inMenu, type OpenApp, type PageJ, useOpenApps } from '../../shared/apps.ts';
import { useMay } from '../../shared/rights.ts';
import { PublicButton, PublicState } from '../forms/index.ts';
import { t } from '../../i18n/index.ts';
import { pagePointed, viewPointed } from '../../shared/pointing.ts';
import { AskButton } from '../asking/index.ts';
import { live, RecordForm } from '../base/index.ts';
import { Closed } from '../rights/index.ts';
import { Board, everyRecord, ModelView, shaped } from '../views/index.ts';
import { SHAPE_OF } from '@kete/views/fits';
import { Waiting } from './waits.tsx';

const Gone = () => <Problem error={new ApiError('app_unknown', 404)} />;

/** Where an application opens: on its first page. */
export function AppStart() {
  const { id: company, mayManage } = useCompany();
  const { app: id } = useParams({ strict: false }) as { app: string };
  const apps = useOpenApps();
  if (!apps) return <Loading />;
  const app = apps.find((a) => a.id === id);
  if (!app) return <Gone />;
  const first = inMenu(app)[0] ?? app.pages[0];
  if (first)
    return (
      <Navigate
        to="/c/$company/apps/$app/$page"
        params={{ company, app: id, page: first.id }}
        replace
      />
    );
  return (
    <>
      <PageHead title={app.name} />
      <div className="sc">
        <div className="col w">
          <Empty>
            <p>{t('app_no_page')}</p>
            {mayManage && (
              <Link
                className="btn pri"
                to="/c/$company/setup/$app/$what"
                params={{ company, app: id, what: 'page' }}
              >
                {t('add_page')}
              </Link>
            )}
          </Empty>
        </div>
      </div>
    </>
  );
}

export function AppPage() {
  const { app: id, page: which } = useParams({ strict: false }) as { app: string; page: string };
  const apps = useOpenApps();
  if (!apps) return <Loading />;
  const app = apps.find((a) => a.id === id);
  if (!app) return <Gone />;
  const page = app.pages.find((p) => p.id === which);
  if (!page) return <Problem error={new ApiError('page_unknown', 404)} />;
  return <One key={which} app={app} page={page} />;
}

function One({ app, page }: { app: OpenApp; page: PageJ }) {
  const head = (acts?: ReactNode) => <Head app={app} page={page} acts={acts} />;
  if (page.board) return <OnBoard app={app} page={page} head={head} />;
  return <OnModel app={app} page={page} head={head} />;
}

/** The name of the page, whom to ask, and what one does there first. */
function Head({ app, page, acts }: { app: OpenApp; page: PageJ; acts: ReactNode }) {
  const { id: company, mayManage } = useCompany();
  return (
    <>
      <PageHead
        title={
          <>
            <span className="mob3">
              {app.name} <Icon name="right" size={12} />{' '}
            </span>
            {page.name}
          </>
        }
      >
        {mayManage && (
          <Link
            className="ib mob"
            to="/c/$company/setup/$app/$what"
            params={{ company, app: app.id, what: 'pages' }}
            aria-label={t('configure')}
          >
            <Icon name="sliders" />
          </Link>
        )}
        <AskButton app={app} />
        {acts}
      </PageHead>
      <PageTabs app={app} />
    </>
  );
}

/** The menu of an application where there is no room for a bar. */
export function PageTabs({ app }: { app: OpenApp }) {
  const { id: company } = useCompany();
  const pages = inMenu(app);
  if (pages.length < 2) return null;
  return (
    <nav className="tabs ptabs" aria-label={t('pages_of', { name: app.name })}>
      {pages.map((p) => (
        <Link
          key={p.id}
          to="/c/$company/apps/$app/$page"
          params={{ company, app: app.id, page: p.id }}
          activeProps={{ className: 'on' }}
          activeOptions={{ includeSearch: false }}
        >
          {p.name}
        </Link>
      ))}
    </nav>
  );
}

type Shown = { app: OpenApp; page: PageJ; head(acts?: ReactNode): ReactNode };

/** What waits, then the figures; or the figures alone. */
function OnBoard({ app, page, head }: Shown) {
  const { data: boards, error, refetch } = useBoards();
  const { data: views = [] } = useViews();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!boards) return <Loading />;
  const board = boards.find((b) => b.id === page.board);
  const holds = (board?.tiles ?? []).slice(0, 12).flatMap(({ view }) => {
    const kept = views.find((v) => v.id === view)?.view;
    if (!kept) return [];
    const { label, holds = [] } = viewPointed(kept);
    return holds.map((h) => ({ ...h, label }));
  });
  return (
    <>
      {head()}
      <div className="sc" {...pagePointed({ label: page.name, holds })}>
        <div className="base">
          {page.aim === 'home' && <Waiting app={app} />}
          {board ? (
            <Board key={board.id} board={board} title={false} />
          ) : (
            <p className="tx">{t('error_board_unknown')}</p>
          )}
        </div>
      </div>
    </>
  );
}

function OnModel({ app, page, head }: Shown) {
  const { data: models, error, refetch } = useModels();
  const { data: views } = useViews();
  const model = models?.find((m) => m.id === page.model);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!models || !views) return <Loading />;
  if (!model) return <Closed page={page.model!} />;
  if (page.aim === 'form') return <OnForm app={app} page={page} head={head} />;
  const shape = SHAPE_OF[page.aim] ?? 'table';
  // Its view may have been deleted: the page still does what it is for.
  const bare = page.aim === 'list' || !page.views.some((id) => views.some((v) => v.id === id));
  return (
    <ModelView
      model={model}
      views={page.views}
      {...(bare && { start: shaped(everyRecord(model.id), shape, live(model)) })}
      on={{ app: app.id, page: page.id }}
      quick={page.quick}
      head={head}
    />
  );
}

/** To fill in, without seeing anything else. */
function OnForm({ app, page, head }: Shown) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const model = models.find((m) => m.id === page.model)!;
  const { mayManage } = useCompany();
  const may = useMay();
  const go = useNavigate();
  const [filled, fill] = useState(0);
  const at = { app: app.id, page: page.id };
  return (
    <>
      {head(mayManage && <PublicButton {...at} />)}
      <div className="sc" {...pagePointed({ label: page.name, holds: [{ model: model.id }] })}>
        <div className="col form1">
          {mayManage && <PublicState {...at} />}
          {may.write(model.id) ? (
            <RecordForm key={filled} model={model} onPage onDone={() => fill(filled + 1)} />
          ) : (
            <p className="tx">{t('form_closed')}</p>
          )}
          {filled > 0 && (
            <p className="tx" role="status">
              {t('n_sent', { n: filled })}{' '}
              <Button
                kind="gh"
                onClick={() =>
                  void go({
                    to: '/c/$company/base/$model',
                    params: { company, model: model.id },
                  })
                }
              >
                {t('see_records')}
              </Button>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
