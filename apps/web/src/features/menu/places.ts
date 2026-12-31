import { useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useCompany } from '../../shared/api.ts';
import { useAppHere } from '../../shared/apps.ts';
import { useTeam } from '../../shared/team.tsx';
import { walk } from '../../shared/trail.ts';

/** Where one may be. Each has its own second bar, but the first. */
export type Place = 'today' | 'talks' | 'apps' | 'company' | 'administration';
export type WithBar = Exclude<Place, 'today'>;
const IN: Record<string, Place> = {
  today: 'today',
  requests: 'today',
  talks: 'talks',
  people: 'talks',
  agents: 'talks',
  mail: 'talks',
  apps: 'apps',
  setup: 'apps',
  boards: 'apps',
  base: 'apps',
  company: 'company',
  models: 'company',
  teams: 'company',
  diagram: 'company',
  projects: 'company',
  objectives: 'company',
  files: 'company',
  memory: 'company',
  history: 'company',
  cases: 'company',
  administration: 'administration',
};

/** The address, cut where it matters: `/c/<company>/<page>/<which>/<record>`. */
export function useHere() {
  const { mayManage } = useCompany();
  const { teams, isIn } = useTeam();
  const { me } = useCompany();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search }) as Search;
  const [, , , page = '', which = ''] = pathname.split('/');
  let place: Place | undefined = IN[page];
  // A team talks, and a team is: the same page is in one place or the other.
  if (page === 'teams' && which && search.show !== 'about') {
    const team = teams.find((g) => g.id === which);
    if (team && isIn(team, me.id)) place = 'talks';
  }
  // So does a project.
  if (page === 'projects' && search.show === 'talk') place = 'talks';
  // Someone new to the company is not a talk yet.
  if (page === 'agents' && which === 'new') place = 'company';
  if (page === 'connections' && mayManage) place = 'administration';
  // The tables by themselves are for whoever looks after them.
  if (page === 'base' && mayManage && (which === 'diagram' || search.raw)) place = 'administration';
  /** On a phone, the list of the place is a page of its own. */
  const list =
    !which && !!place && page === place && !search.show && page !== 'today' && page !== 'apps';
  return { page, which, search, place, list, pathname };
}
type Search = { show?: string; talk?: string; raw?: boolean };

const last = new Map<string, { to: string; search: object }>();
/** The last page seen in a place, as long as this tab is open. */
export const lastIn = (company: string, place: Place) => last.get(`${company}:${place}`);
export function useRemember(company: string) {
  const { place, list, pathname, search } = useHere();
  const app = useAppHere().app?.id;
  useEffect(() => {
    walk(company, { to: pathname, search, app });
    if (place && !list) last.set(`${company}:${place}`, { to: pathname, search });
  }, [company, place, list, pathname, search, app]);
}
export const narrow = () => matchMedia('(max-width: 860px)').matches;
