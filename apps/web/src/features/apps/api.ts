import { useQuery } from '@tanstack/react-query';
import { call, useCompany } from '../../shared/api.ts';

export type Kind = 'model' | 'skill' | 'agent' | 'team' | 'attribution' | 'view' | 'board';
/** The server says what it holds: only names are read here. */
export type AppFile = { suscito: number; name: string; models: { id: string; name: string }[] };
export type Reused = Record<string, string>;
export interface InstalledApp {
  id: string;
  name: string;
  about: string;
  counts: Partial<Record<Kind, number>>;
}
export interface Look {
  name: string;
  about: string;
  models: {
    id: string;
    name: string;
    fields: string[];
    reused: boolean;
    fits: { id: string; name: string }[];
  }[];
  agents: { name: string; role: string; level: 'read' | 'propose' | 'write' }[];
  skills: string[];
  teams: string[];
  attributions: { name: string; holder: string | null; paused: boolean }[];
  views: { name: string; model: string }[];
  boards: string[];
}
export interface Removal {
  gone: { kind: Kind; name: string }[];
  stay: { kind: Kind; name: string; why: string }[];
}

const useAsked = <T>(key: unknown[], ask: (path: string) => Promise<T>) => {
  const { id, path } = useCompany();
  return useQuery({ queryKey: [id, ...key], queryFn: () => ask(path) });
};
export const useApps = () =>
  useAsked(['apps'], (path) =>
    call<{ installed: InstalledApp[]; ready: { key: string; name: string; about: string }[] }>(
      'GET',
      `${path}/apps`,
    ),
  );
export const useRemoval = (app: string) =>
  useAsked(['app-removal', app], (path) => call<Removal>('GET', `${path}/apps/${app}/removal`));
