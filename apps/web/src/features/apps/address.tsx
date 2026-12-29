// An address that names a table or a board leads to the page of an application that shows it.
import { Loading } from '@kete/ui';
import { Navigate, useParams, useSearch } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { useAlone } from '../../shared/alone.ts';
import { useModelAddress, useOpenApps } from '../../shared/apps.ts';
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
  const { model } = useParams({ strict: false }) as { model: string };
  const { raw, ...search } = useSearch({ strict: false }) as InBase & { raw?: boolean };
  const find = useModelAddress();
  if (raw) return <ModelPage />;
  if (!find) return <Loading />;
  const address = find(model, search.view);
  if (!address) return <ModelPage />;
  const { to, params, view } = address;
  if (!view) delete search.view;
  return <Navigate to={to} params={params} search={search} replace />;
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
