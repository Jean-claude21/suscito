// An address that names a table or a board leads to the page of an application that shows it.
import { Loading } from '@kete/ui';
import { Navigate, useParams, useSearch } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { useAlone } from '../../shared/alone.ts';
import { holding, pageShowing, useOpenApps } from '../../shared/apps.ts';
import { lastApp } from '../../shared/trail.ts';
import { BoardPage, type InBase, ModelPage } from '../views/index.ts';

/** Those one goes through from here: a tab that holds one application never leaves it. */
function useApps() {
  const alone = useAlone(useCompany().id);
  const apps = useOpenApps();
  return alone ? apps?.filter((a) => a.id === alone) : apps;
}

/** `raw`: the table itself, for whoever looks after them all. */
export function ModelAddress() {
  const { id: company } = useCompany();
  const { model } = useParams({ strict: false }) as { model: string };
  const { raw, ...search } = useSearch({ strict: false }) as InBase & { raw?: boolean };
  const apps = useApps();
  if (raw) return <ModelPage />;
  if (!apps) return <Loading />;
  const app = holding(
    apps.filter((a) => pageShowing(a, model)),
    model,
    lastApp(company),
  );
  const page = app && pageShowing(app, model, search.view);
  if (!page) return <ModelPage />;
  // What it opens on by itself has no need of being named.
  if (page.aim !== 'list' && search.view === page.views[0]) delete search.view;
  return (
    <Navigate
      to="/c/$company/apps/$app/$page"
      params={{ company, app: app.id, page: page.id }}
      search={search}
      replace
    />
  );
}

export function BoardAddress() {
  const { id: company } = useCompany();
  const { board } = useParams({ strict: false }) as { board: string };
  const apps = useApps();
  if (!apps) return <Loading />;
  const last = lastApp(company);
  const all = apps.filter((a) => a.pages.some((p) => p.board === board));
  const app = all.find((a) => a.id === last) ?? all[0];
  const page = app?.pages.find((p) => p.board === board);
  if (!page) return <BoardPage id={board} />;
  return (
    <Navigate
      to="/c/$company/apps/$app/$page"
      params={{ company, app: app!.id, page: page.id }}
      replace
    />
  );
}
