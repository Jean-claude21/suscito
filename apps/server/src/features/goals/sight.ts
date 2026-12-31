// Who sees a goal, and who changes it. A place is a team, a project or the whole company: the module of
// goals knows none of them.
import { KeteError, type Scoped } from '@kete/core';
import type { Place } from '@kete/goals';
import type { Team, Work } from '@kete/work';
import { stoodFor } from '../absences/index.ts';

/** The whole company: everyone sees what it wants, and only who manages it says so. */
export const ALL = 'company';
export interface Sight {
  /** Of their teams and those above them, of their projects, and theirs to answer for. */
  sees(goal: { place: Place; definition: { owner: string } }): boolean;
  /** Whoever leads the place, and whoever manages. */
  leads(place: Place): boolean;
}

/** A team, and all those it depends on. */
const up = (teams: Team[], from: Team[]): Set<string> => {
  const seen = new Set<string>();
  for (let next = from; next.length;) {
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
  // Whoever stands in for someone answers for what they lead, until they are back.
  const as = new Set([who.id, ...(await stoodFor(tx, who.id))]);
  const isIn = ({ members }: { members: { id: string }[] }) => members.some((m) => as.has(m.id));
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
      as.has(definition.owner) ||
      place.kind === ALL ||
      (place.kind === 'team' ? mine : joined).has(place.id),
    leads: (place) => who.manages || (who.works && as.has(leadOf(place) ?? '')),
  };
}

/** A goal is kept in a team or in a project that is there. */
export async function placeThere(
  tx: Scoped,
  work: Pick<Work, 'teams' | 'projects'>,
  { kind, id }: Place,
): Promise<void> {
  if (kind === ALL) {
    const { rows } = await tx.query<{ here: string }>('select kete_space() as here');
    if (rows[0]!.here !== id) throw new KeteError('bad_request');
    return;
  }
  if (kind !== 'team' && kind !== 'project') throw new KeteError('bad_request');
  const all = kind === 'team' ? await work.teams(tx) : await work.projects(tx);
  if (!all.some((p) => p.id === id)) throw new KeteError(`${kind}_unknown`, 404);
}
