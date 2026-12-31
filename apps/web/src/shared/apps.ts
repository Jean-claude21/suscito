// The applications open to whoever looks, and which one is on the screen.
import type { Page, Task } from '@kete/views';
import { type IconName, isIcon } from '@kete/ui';
import { useRouterState } from '@tanstack/react-router';
import { type CaseJ, type Json, useCompany, useRead } from './api.ts';
import { useAlone } from './alone.ts';
import { cameFrom, lastApp, type Left } from './trail.ts';

export type PageJ = Json<Page>;
export interface OpenApp {
  id: string;
  name: string;
  about: string;
  icon: string;
  /** The agent one asks about it. */
  holder: string | null;
  /** Those open to them, in the order of its menu. */
  pages: PageJ[];
  /** The tables its pages look at. */
  models: string[];
  /** The work it brought. */
  attributions: string[];
  /** What is ready to be asked about its tables. */
  tasks: Task[];
}
export type PinKind =
  'talk' | 'agent' | 'person' | 'team' | 'project' | 'board' | 'model' | 'app' | 'page';
export interface Pin {
  kind: PinKind;
  id: string;
}
export interface Menu {
  apps: OpenApp[];
  pins: Pin[];
  /** Those pinned, whatever their age. */
  talks: CaseJ[];
}
export const useMenu = () => useRead<Menu>(['menu'], '/menu').data;
/** Undefined until it is known. */
export const useOpenApps = () => useMenu()?.apps;

export const iconOf = (app: { icon: string }): IconName => (isIcon(app.icon) ? app.icon : 'box');
export const PAGE_ICON = {
  home: 'home',
  list: 'list',
  steps: 'columns',
  calendar: 'calendar',
  plan: 'timeline',
  gallery: 'image',
  results: 'chart',
  form: 'pen',
} as const satisfies Record<PageJ['aim'], IconName>;

export const inMenu = (app: OpenApp) => app.pages.filter((p) => !p.out);
/** Whoever has one application has no list to go through. */
export function useOnlyApp(): OpenApp | undefined {
  const { mayManage } = useCompany();
  const apps = useOpenApps();
  return !mayManage && apps?.length === 1 ? apps[0] : undefined;
}

/** The application that shows this table: the one just left, or the first. */
export const holding = (apps: OpenApp[], model: string, last: string | undefined) => {
  const all = apps.filter((a) => a.models.includes(model));
  return all.find((a) => a.id === last) ?? all[0];
};
/** Where a table is read in an application: with this view, else as a list, else as it can be. */
export function pageShowing(app: OpenApp, model: string, view?: string): PageJ | undefined {
  const its = app.pages.filter((p) => p.model === model && p.aim !== 'form');
  return (
    (view && its.find((p) => p.views.includes(view))) ||
    its.find((p) => p.aim === 'list' && !p.out) ||
    its.find((p) => !p.out) ||
    its[0]
  );
}

/** The address of a table: the page that shows it, in the application one is in when it has one. */
export function useModelAddress() {
  const { id: company } = useCompany();
  const all = useOpenApps();
  const alone = useAlone(company);
  if (!all) return undefined;
  const apps = alone ? all.filter((a) => a.id === alone) : all;
  return (model: string, view?: string) => {
    const app = holding(
      apps.filter((a) => pageShowing(a, model)),
      model,
      lastApp(company),
    );
    const page = app && pageShowing(app, model, view);
    if (!page) return undefined;
    return {
      to: '/c/$company/apps/$app/$page' as const,
      params: { company, app: app.id, page: page.id },
      // What it opens on by itself has no need of being named.
      view: page.aim !== 'list' && view === page.views[0] ? undefined : view,
    };
  };
}

/** The application of this address, and its page. A record belongs to the one that shows its table. */
export function useAppHere(): { app?: OpenApp; page?: PageJ; setting: boolean } {
  const { id: company, mayManage } = useCompany();
  const apps = useOpenApps() ?? [];
  const alone = useAlone(company);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [, , , what = '', first = '', second = ''] = pathname.split('/');
  const setting = what === 'setup';
  const only = alone ? apps.filter((a) => a.id === alone) : apps;
  const app =
    what === 'apps' || setting
      ? only.find((a) => a.id === first)
      : what === 'base' && second
        ? holding(only, first, lastApp(company))
        : undefined;
  if (!app) return { ...(only.length && alone && { app: only[0]! }), setting: false };
  const page =
    what === 'apps' ? app.pages.find((p) => p.id === second) : pageShowing(app, first, undefined);
  return { app, ...(page && !setting && { page }), setting: setting && mayManage };
}

/** The page of an application one was on just before: the way back is named after it. */
export function useLeft(): (Omit<Left, 'app'> & { app: OpenApp }) | undefined {
  const apps = useOpenApps();
  const left = cameFrom(useRouterState({ select: (s) => s.location.pathname }));
  const app = left?.app && apps?.find((a) => a.id === left.app);
  return app ? { ...left, app } : undefined;
}
