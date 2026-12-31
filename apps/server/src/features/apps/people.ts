// The agents and the teams a file brings, with what they know: made once, in the order they lean on.
import type { Scoped } from '@kete/core';
import type { Engine } from '../../engine.ts';
import type { Account } from '../accounts/index.ts';
import type { Made } from './install.ts';
import { type AppFile, INSTALLER } from './shape.ts';

/** `ids`: what each one is called here, filled as they come. */
export async function bringPeople(
  tx: Scoped,
  work: Engine['work'],
  { skills, agents, teams }: Pick<AppFile, 'skills' | 'agents' | 'teams'>,
  { by, ids }: { by: Pick<Account, 'id'>; ids: Map<string, string> },
): Promise<Made[]> {
  const made: Made[] = [];
  const known = (d: { skills: string[] }) => d.skills.map((s) => ids.get(s)!);
  const place = (who: string | null) => who && (who === INSTALLER ? by.id : ids.get(who)!);
  for (const { id: named, ...s } of skills) {
    const { id } = await work.saveSkill(tx, s, { by: { kind: 'person', id: by.id } });
    ids.set(named, id);
    made.push({ kind: 'skill', id });
  }
  for (const a of agents) {
    const { id } = await work.saveAgent(tx, {
      owner: by.id,
      definition: { ...a.definition, skills: known(a.definition) },
    });
    ids.set(a.id, id);
    made.push({ kind: 'agent', id });
  }
  for (const t of teams) {
    const { definition: d } = t;
    // Whoever installs it is of the team: they see what it does.
    const members = [
      ...d.members.map((m) => ({ ...m, id: m.kind === 'agent' ? ids.get(m.id)! : by.id })),
      { kind: 'person' as const, id: by.id },
    ];
    const roles = d.roles.map((r) => ({ ...r, who: place(r.who) }));
    const { id } = await work.saveTeam(tx, {
      definition: { ...d, skills: known(d), members, roles, lead: place(d.lead) },
    });
    ids.set(t.id, id);
    made.push({ kind: 'team', id });
  }
  // Once they are all there: one may be above another that came before it.
  const placed = new Map((await work.teams(tx)).map((g) => [g.id, g]));
  for (const t of teams)
    if (t.parent) {
      const { id, definition } = placed.get(ids.get(t.id)!)!;
      await work.saveTeam(tx, { id, definition, parent: ids.get(t.parent)! });
    }
  return made;
}
