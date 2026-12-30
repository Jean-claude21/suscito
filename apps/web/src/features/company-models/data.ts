import type {
  CompanyLook,
  StartShown,
} from '../../../../server/src/features/company-models/index.ts';
import { type Json, useRead } from '../../shared/api.ts';

export type LookJ = Json<CompanyLook>;
export type StartJ = Json<StartShown>;
export interface Said {
  answers: Record<string, string>;
  without: string[];
  names: Record<string, string>;
}
export interface Example {
  id: string;
  title: string;
  model: string;
  /** Otherwise it came of the example since. */
  made_up: boolean;
}

export const useCompanyModels = () =>
  useRead<{ key: string; name: string; about: string; icon: string }[]>(
    ['company-models'],
    '/company-models',
  );
export const useStart = (wanted: boolean) => useRead<StartJ>(['start'], '/start', wanted);
export const useExample = () => useRead<Example[]>(['start', 'example'], '/start/example');
