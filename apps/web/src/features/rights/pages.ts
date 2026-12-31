import { call, useDo, useModels, useRead } from '../../shared/api.ts';
import type { Level } from '../../shared/rights.ts';
import { type Key, t } from '../../i18n/index.ts';

export type Kind = 'everyone' | 'team' | 'one';
export interface Rule {
  kind: Kind;
  id: string;
  page: string;
  level: Level;
}
export const CASES = 'cases';
/** Every page without a rule of its own. */
export const OTHERS = '*';

export const levelName = (level: Level) => t(`access_${level}` satisfies Key);
/** A case belongs to no one: there is no « only theirs ». */
export const levelsOf = (page: string): Level[] =>
  page === CASES ? ['write', 'read', 'none'] : ['write', 'read', 'mine', 'none'];

/** What can be opened or closed, by its name. */
export function usePages() {
  const { data: models } = useModels();
  const pages = [
    ...(models ?? []).map(({ id, name }) => ({ id, name })),
    { id: CASES, name: t('nav_cases') },
  ];
  return {
    loaded: !!models,
    pages,
    nameOf: (page: string) =>
      page === OTHERS ? t('other_pages') : (pages.find((p) => p.id === page)?.name ?? ''),
  };
}
export const useRules = () => useRead<Rule[]>(['rights'], '/rights');
export const useSetRight = () =>
  useDo<{ who: { kind: Kind; id: string }; page: string; level: Level | null }>(
    (path, change) => call('PUT', `${path}/rights`, change),
    { then: ['rights'] },
  );
