// The same application with less in it: some of its tables, or one of its agents, are not wanted.
import { without } from './guests.ts';
import { type AppFile, INSTALLER } from './shape.ts';

/** Without these tables of its own: neither they, nor what shows them, nor what leaned on them. */
export function less(file: AppFile, tables: string[]): AppFile {
  if (!tables.length) return file;
  const gone = new Set(tables);
  const has = (x: { model?: string | undefined }) => !x.model || !gone.has(x.model);
  return without(
    {
      ...file,
      pages: file.pages.filter(has),
      tasks: file.tasks.filter(has),
      papers: file.papers.filter(has),
      rights: file.rights.filter(has),
    },
    gone,
  );
}

type Team = AppFile['teams'][number]['definition'];
/** A team where a person does what these agents did. */
export const teamWithout = (d: Team, gone: Set<string>): Team => {
  const stays = (id: string | null) => (id && gone.has(id) ? INSTALLER : id);
  return {
    ...d,
    lead: stays(d.lead),
    roles: d.roles.map((r) => ({ ...r, who: stays(r.who) })),
    members: d.members.filter((m) => m.kind !== 'agent' || !gone.has(m.id)),
  };
};

/** Without these agents and these teams. What an agent answered for comes back to whoever installs it. */
export function withoutPeople(file: AppFile, gone: Set<string>): AppFile {
  if (!gone.size) return file;
  const { holder, ...rest } = file;
  const kept = holder && !gone.has(holder) ? holder : undefined;
  return {
    ...rest,
    ...(kept && { holder: kept }),
    agents: file.agents.filter((a) => !gone.has(a.id)),
    teams: file.teams.flatMap(({ parent, ...t }) =>
      gone.has(t.id)
        ? []
        : [
            {
              ...t,
              ...(parent && !gone.has(parent) && { parent }),
              definition: teamWithout(t.definition, gone),
            },
          ],
    ),
    attributions: file.attributions.map(({ team, role, ...a }) => {
      const { holder: by } = a.definition;
      const mine = by.kind === 'agent' && gone.has(by.id);
      return {
        ...a,
        ...(team && !gone.has(team) && { team, ...(role && { role }) }),
        definition: {
          ...a.definition,
          ...(mine && { holder: { kind: 'person' as const, id: INSTALLER } }),
        },
      };
    }),
    // Nobody is left to ask.
    tasks: file.tasks.flatMap((task) => {
      const agent = task.agent && gone.has(task.agent) ? null : task.agent;
      return agent || kept ? [{ ...task, agent }] : [];
    }),
    rights: file.rights.filter((r) => !gone.has(r.who.id)),
  };
}
