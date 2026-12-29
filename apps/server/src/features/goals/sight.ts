// Who sees a goal, and who changes it. A place is a team or a project; the module of goals knows neither.
import { KeteError, type Scoped } from '@kete/core';
import type { Place } from '@kete/goals';
import type { Team, Work } from '@kete/work';

export interface Sight {
  /** Of their teams and those above them, of their projects, and theirs to answer for. */
  sees(goal: { place: Place; definition: { owner: string } }): boolean;
  /** Whoever leads the place, and whoever manages. */
  leads(place: Place): boolean;
}

/** A team, and all those it depends on. */
const up = (teams: Team[], from: Team[]): Set<string> => {
  const seen = new Set<string>();
  for (let next = from; next.length; ) {
    for (const t of next) seen.add(t.id);
    next = teams.filter((t) => !seen.has(t.id) && next.some((n) => n.parent === t.id));
  }
  return seen;
};

export async function sightOf(
  tx: Scoped,
  work: Pick<Work, 'teams' | 'projects'>,
  who: { id: string; manages: boolean; works: boolean },
): Promise<Sight> {
  const teams = await work.teams(tx);
  const projects = await work.projects(tx);
  const isIn = ({ members }: { members: { id: string }[] }) =>
    members.some((m) => m.id === who.id);
  const mine = up(
    teams,
    teams.filter((t) => isIn(t.definition)),
  );
  const joined = new Set(projects.filter((p) => isIn(p.definition)).map((p) => p.id));
  const leadOf = ({ kind, id }: Place) =>
    (kind === 'team' ? teams : projects).find((p) => p.id === id)?.definition.lead;
  return {
    sees: ({ place, definition }) =>
      who.manages ||
      definition.owner === who.id ||
      (place.kind === 'team' ? mine : joined).has(place.id),
    leads: (place) => who.manages || (who.works && leadOf(place) === who.id),
  };
}

/** A goal is kept in a team or in a project that is there. */
export async function placeThere(
  tx: Scoped,
  work: Pick<Work, 'teams' | 'projects'>,
  { kind, id }: Place,
): Promise<void> {
  if (kind !== 'team' && kind !== 'project') throw new KeteError('bad_request');
  const all = kind === 'team' ? await work.teams(tx) : await work.projects(tx);
  if (!all.some((p) => p.id === id)) throw new KeteError(`${kind}_unknown`, 404);
}
