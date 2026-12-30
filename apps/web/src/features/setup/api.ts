import type { Aim } from '@kete/views/fits';
import { useQuery } from '@tanstack/react-query';
import { call, useCompany, useDo } from '../../shared/api.ts';
import type { PageJ } from '../../shared/apps.ts';

export type Kind = 'model' | 'skill' | 'agent' | 'team' | 'attribution' | 'view' | 'board';
/** The server says what it holds: only names are read here. */
export type AppFile = {
  suscito: number;
  name: string;
  about?: string;
  models: { id: string; name: string }[];
};
export type Reused = Record<string, string>;
export interface Look {
  name: string;
  about: string;
  icon: string;
  holder: string | null;
  models: {
    id: string;
    name: string;
    fields: string[];
    reused: boolean;
    /** Of another application: it links to it when it is here, and does without otherwise. */
    guest: boolean;
    fits: { id: string; name: string }[];
  }[];
  agents: { name: string; role: string; level: 'read' | 'propose' | 'write' }[];
  skills: string[];
  teams: string[];
  attributions: { name: string; holder: string | null; auto: boolean; paused: boolean }[];
  views: { name: string; model: string }[];
  boards: string[];
  pages: { id: string; name: string; aim: Aim; model: string | null }[];
}
export interface Removal {
  gone: { kind: Kind; name: string }[];
  stay: { kind: Kind; name: string; why: string }[];
}
/** One application, for whoever sets it: every page, also those that show nothing any more. */
export interface WholeApp {
  id: string;
  name: string;
  about: string;
  icon: string;
  holder: string | null;
  pages: (PageJ & { lost: boolean })[];
  models: string[];
  /** How many records each table holds. */
  records: Record<string, number>;
  made: { kind: Kind; id: string }[];
}

const useAsked = <T>(key: unknown[], ask: (path: string) => Promise<T>) => {
  const { id, path } = useCompany();
  return useQuery({ queryKey: [id, ...key], queryFn: () => ask(path) });
};
export const useReadyApps = () =>
  useAsked(['apps'], (path) =>
    call<{ ready: { key: string; name: string; about: string; icon: string }[] }>(
      'GET',
      `${path}/apps`,
    ),
  );
export const useWholeApp = (id: string) =>
  useAsked(['app', id], (path) => call<WholeApp>('GET', `${path}/apps/${id}`));
export const useRemoval = (app: string) =>
  useAsked(['app-removal', app], (path) => call<Removal>('GET', `${path}/apps/${app}/removal`));

export type Change =
  | { do: 'app.set'; name?: string; about?: string; icon?: string; holder?: string | null }
  | { do: 'page.set'; page: string; name?: string; out?: boolean }
  | { do: 'page.add'; name: string; aim: Aim; model?: string }
  | { do: 'page.order'; pages: string[] }
  | { do: 'page.remove' | 'page.back'; page: string }
  | { do: 'table.add'; name: string; steps: boolean };
export const useChange = (app: string, quiet = false) =>
  useDo<Change, { page?: string; model?: string }>(
    (path, change) => call('POST', `${path}/apps/${app}/change`, change),
    { then: ['app', 'menu', 'models', 'views', 'boards'], quiet },
  );
/** Its pages leave the menu, or come back to it as they were. */
export const useGone = (app: string) =>
  useDo<boolean>((path, gone) => call('POST', `${path}/apps/${app}/gone`, { gone }), {
    then: ['menu', 'app'],
  });
