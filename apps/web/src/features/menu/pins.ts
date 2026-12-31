import type { IconName } from '@kete/ui';
import { call, type CaseJ, useBoards, useCompany, useDo, useModels } from '../../shared/api.ts';
import {
  iconOf,
  type Menu,
  type OpenApp,
  PAGE_ICON,
  type PageJ,
  type Pin,
  useOpenApps,
} from '../../shared/apps.ts';
import { CHANNEL, useTalkAs, useUnread } from '../../shared/talks.tsx';
import { useTeam, type Who } from '../../shared/team.tsx';

export const usePin = () =>
  useDo<Pin & { on: boolean }>(
    (path, { kind, id, on }) => call(on ? 'PUT' : 'DELETE', `${path}/menu/pins/${kind}/${id}`),
    { then: ['menu'] },
  );

/** One line of a bar: what it is called, what stands before its name, and where it leads. */
export interface Row {
  pin?: Pin;
  name: string;
  face: { icon: IconName } | { who: Who } | { talk: CaseJ };
  to: string;
  search?: object;
  /** Not read yet. */
  n?: number;
  /** An agent waits for someone's word in it. */
  waits?: boolean;
}

/** How each thing one may pin is shown, wherever it is. */
export function useRows() {
  const { id: company } = useCompany();
  const { who, teams, work } = useTeam();
  const unread = useUnread();
  const { data: models = [] } = useModels();
  const { data: boards = [] } = useBoards();
  const apps = useOpenApps() ?? [];
  const as = useTalkAs();
  const at = `/c/${company}`;
  const talk = (c: CaseJ): Row => ({
    pin: { kind: 'talk', id: c.id },
    name: as(c).name,
    // A mark is enough beside a name: what a channel is, is told by its shape.
    face: c.channel ? { icon: CHANNEL[c.channel] } : c.project ? { icon: 'flag' } : { talk: c },
    to: `${at}/talks/${c.id}`,
    n: c.unread,
    waits: c.waiting > 0,
  });
  const one = (w: Who): Row => ({
    pin: { kind: w.kind, id: w.id },
    name: w.name,
    face: { who: w },
    to: `${at}/${w.kind === 'agent' ? 'agents' : 'people'}/${w.id}`,
    n: unread.with(w.id),
  });
  const team = (id: string): Row | undefined => {
    const found = teams.find((g) => g.id === id);
    return (
      found && {
        pin: { kind: 'team', id },
        name: found.definition.name,
        face: { icon: 'users' },
        to: `${at}/teams/${id}`,
        n: unread.with(id),
      }
    );
  };
  const project = (id: string): Row | undefined => {
    const found = work?.projects.find((p) => p.id === id);
    return (
      found && {
        pin: { kind: 'project', id },
        name: found.definition.name,
        face: { icon: 'flag' },
        to: `${at}/projects/${id}`,
        n: unread.with(id),
      }
    );
  };
  const board = (id: string): Row | undefined => {
    const found = boards.find((b) => b.id === id);
    return (
      found && {
        pin: { kind: 'board', id },
        name: found.name,
        face: { icon: found.private ? 'lock' : 'boards' },
        to: `${at}/boards/${id}`,
      }
    );
  };
  const model = (id: string): Row | undefined => {
    const found = models.find((m) => m.id === id);
    return (
      found && {
        pin: { kind: 'model', id },
        name: found.name,
        face: { icon: 'table' },
        to: `${at}/base/${id}`,
      }
    );
  };
  const app = (a: OpenApp): Row => ({
    pin: { kind: 'app', id: a.id },
    name: a.name,
    face: { icon: iconOf(a) },
    to: `${at}/apps/${a.id}`,
  });
  const page = (a: OpenApp, p: PageJ): Row => ({
    pin: { kind: 'page', id: p.id },
    name: p.name,
    face: { icon: PAGE_ICON[p.aim] },
    to: `${at}/apps/${a.id}/${p.id}`,
  });
  const pinned = ({ pins, talks }: Menu): Row[] =>
    pins.flatMap(({ kind, id }): Row | Row[] => {
      if (kind === 'talk') {
        const found = talks.find((c) => c.id === id);
        return found ? talk(found) : [];
      }
      if (kind === 'team') return team(id) ?? [];
      if (kind === 'project') return project(id) ?? [];
      if (kind === 'board') return board(id) ?? [];
      if (kind === 'model') return model(id) ?? [];
      if (kind === 'app') return apps.filter((a) => a.id === id).map(app);
      if (kind === 'page')
        return apps.flatMap((a) => a.pages.filter((p) => p.id === id).map((p) => page(a, p)));
      const found = who(id);
      return found ? one(found) : [];
    });
  return { talk, one, team, project, board, model, app, page, pinned };
}
