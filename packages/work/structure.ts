// How the organisation is made, told to an agent: who does what, who leads, what each team aims at.
import type { Scoped } from '@kete/core';
import { z } from 'zod';
import { schema } from './base-tools.ts';
import type { Objective } from './domain.ts';
import type { HeldAttribution } from './model.ts';
import type { Project } from './projects.ts';
import { read } from './read.ts';
import type { Team } from './teams.ts';
import type { ToolExtras } from './tools.ts';
import type { Work } from './work.ts';

type Names = Map<string, string>;

/** The names of everyone these teams and attributions speak of. */
async function namesFor(
  tx: Scoped,
  work: Work,
  teams: Team[],
  held: HeldAttribution[],
): Promise<Names> {
  const all = [
    ...teams.flatMap((g) => g.definition.members),
    ...held.map((a) => a.definition.holder),
  ];
  const people = [...new Set(all.filter((m) => m.kind === 'person').map((m) => m.id))];
  const agents = await work.agents(tx);
  return new Map([
    ['auto', 'done by itself'],
    ...agents.map((a) => [a.id, a.definition.name] as const),
    ...(await work.peopleNames(tx, people)),
  ]);
}

const aim = ({ text, now, target, unit, by }: Objective) =>
  [
    text,
    target === undefined ? '' : ` (${now} of ${target}${unit ? ` ${unit}` : ''} now)`,
    by ? `, by ${by}` : '',
  ].join('');
/** What is followed there, each on its line. */
const wanted = (aims: string[] | undefined) =>
  aims?.length ? ['What is to be reached:', ...aims.map((a) => `- ${a}`)] : [];

/** What the whole company wants: every agent works for it, in a team or not. */
export async function tellCompany(tx: Scoped, work: Work): Promise<string[]> {
  const aims = (await work.aims(tx)).get('company');
  return aims?.length ? [['# The whole company', ...wanted(aims)].join('\n')] : [];
}

/** What a member reads of its own team, before its skills. */
export async function tellTeams(
  tx: Scoped,
  work: Work,
  mine: Team[],
  me: string,
): Promise<string[]> {
  if (!mine.length) return [];
  const all = await work.teams(tx);
  const aims = await work.aims(tx);
  const held = (await work.attributions(tx)).filter(
    (a) => a.enabled && mine.some((g) => g.id === a.team),
  );
  const names = await namesFor(tx, work, mine, held);
  const agents = new Map((await work.agents(tx)).map((a) => [a.id, a.definition.role]));
  const nameOf = (id: string) => (id === me ? 'you' : names.get(id));
  return mine.map(({ id, parent, definition: team }) => {
    const theirs = team.roles.filter((r) => r.who === me);
    const others = team.members.flatMap((m) => {
      const name = names.get(m.id);
      if (m.id === me || !name) return [];
      const does =
        team.roles
          .filter((r) => r.who === m.id)
          .map((r) => r.name)
          .join(', ') || agents.get(m.id);
      return [`${name} (${[m.kind, does].filter(Boolean).join(', ')})`];
    });
    const above = all.find((g) => g.id === parent)?.definition.name;
    const duties = held.filter((a) => a.team === id);
    return [
      `# Your team: ${team.name}`,
      team.purpose,
      above ? `It is part of: ${above}.` : '',
      team.objective ? `What it aims at: ${aim(team.objective)}.` : '',
      ...wanted(aims.get(id)),
      ...theirs.map((r) => `Your role in it: ${r.name}.${r.does ? ` ${r.does}` : ''}`),
      team.lead && nameOf(team.lead) ? `Led by: ${nameOf(team.lead)}.` : '',
      others.length ? `With you: ${others.join(', ')}.` : '',
      duties.length
        ? `Who answers for what: ${duties
            .map((a) => `${a.definition.name}: ${nameOf(a.definition.holder.id) ?? 'no one'}`)
            .join('; ')}.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  });
}

/** The projects still going an agent takes part in: the aim, its part, and what there is to do. */
export async function tellProjects(tx: Scoped, work: Work, me: string): Promise<string[]> {
  const mine = (await work.projects(tx)).filter(
    ({ definition: d }) => !d.ended && d.members.some((m) => m.id === me),
  );
  if (!mine.length) return [];
  const names = await projectNames(tx, work, mine);
  const nameOf = (id: string | null) => (id === me ? 'you' : ((id && names.get(id)) ?? 'no one'));
  const aims = await work.aims(tx);
  return mine.map(({ id, definition: d }) => {
    const part = d.members.find((m) => m.id === me)!.part;
    return [
      `# A project you are in: ${d.name}`,
      `What it aims at: ${aim(d.objective)}.`,
      ...wanted(aims.get(id)),
      d.why,
      part ? `Your role in it: ${part}.` : '',
      d.lead ? `Led by: ${nameOf(d.lead)}.` : '',
      ...d.steps.map(
        (s) =>
          `- [${s.done ? 'x' : ' '}] ${s.name} (${nameOf(s.who)}${s.by ? `, by ${s.by}` : ''})`,
      ),
    ]
      .filter(Boolean)
      .join('\n');
  });
}
const projectNames = async (tx: Scoped, work: Work, projects: Project[]): Promise<Names> => {
  const all = projects.flatMap((p) => p.definition.members);
  const agents = await work.agents(tx);
  return new Map([
    ...agents.map((a) => [a.id, a.definition.name] as const),
    ...(await work.peopleNames(
      tx,
      all.filter((m) => m.kind === 'person').map((m) => m.id),
    )),
  ]);
};
const Finish = z.object({
  project: z.uuid().describe('The id of the project, from `list_projects`.'),
  step: z.uuid().describe('The id of the step.'),
  done: z.boolean().default(true),
});

/** The whole of it, asked for when it is needed. */
export const structureTools = (work: Work): ToolExtras => ({
  list: (now) => [
    {
      name: 'list_teams',
      description:
        'Tells how the organisation is made: each team, the one above it, who leads it, its roles and who holds them, what it aims at, and who answers for what. Call it to know whom to turn to.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'list_projects',
      description:
        'Tells the projects of the organisation: what each aims at, who takes part and as what, and its steps with who does them and by when.',
      inputSchema: { type: 'object', properties: {} },
    },
    ...(now.access.level === 'read'
      ? []
      : [
          {
            name: 'finish_step',
            description:
              'Says that a step of a project given to you is done, once it really is. With `done: false`, that it is not after all.',
            inputSchema: schema(Finish),
          },
        ]),
  ],
  async call(tx, now, name, raw) {
    if (name === 'finish_step') {
      const { project, step, done } = read(Finish, raw);
      if (now.case.kind === 'trial')
        return { text: 'Noted. This is a trial: nothing was written.' };
      const { definition: d } = await work.tickStep(tx, project, step, done, now.agent.id);
      return {
        text: `${d.name}: ${d.steps.filter((s) => s.done).length} of ${d.steps.length} done.`,
      };
    }
    const aims = await work.aims(tx);
    // What is followed is for those who are in it.
    const isIn = (d: { members: { id: string }[] }) => d.members.some((m) => m.id === now.agent.id);
    if (name === 'list_projects') {
      const projects = await work.projects(tx);
      const names = await projectNames(tx, work, projects);
      const nameOf = (id: string | null) => (id && names.get(id)) || null;
      const told = projects.map(({ id, definition: d }) => ({
        id,
        name: d.name,
        why: d.why,
        aims_at: aim(d.objective),
        ...(isIn(d) && { to_reach: aims.get(id) ?? [] }),
        over: d.ended,
        led_by: nameOf(d.lead),
        members: d.members.flatMap((m) =>
          nameOf(m.id) ? { name: nameOf(m.id), role: m.part || null } : [],
        ),
        steps: d.steps.map((s) => ({
          id: s.id,
          name: s.name,
          done_by: nameOf(s.who),
          by: s.by ?? null,
          done: s.done,
        })),
      }));
      return { text: JSON.stringify(told) };
    }
    const teams = await work.teams(tx);
    const held = await work.attributions(tx);
    const names = await namesFor(tx, work, teams, held);
    const nameOf = (id: string | null) => (id && names.get(id)) || null;
    const told = teams.map(({ id, parent, definition: d }) => ({
      id,
      name: d.name,
      purpose: d.purpose,
      part_of: teams.find((g) => g.id === parent)?.definition.name ?? null,
      led_by: nameOf(d.lead),
      aims_at: d.objective && aim(d.objective),
      ...(isIn(d) && { to_reach: aims.get(id) ?? [] }),
      roles: d.roles.map((r) => ({ name: r.name, does: r.does, held_by: nameOf(r.who) })),
      members: d.members.flatMap((m) => nameOf(m.id) ?? []),
      answers_for: held
        .filter((a) => a.enabled && a.team === id)
        .map((a) => ({
          name: a.definition.name,
          held_by: nameOf(a.definition.holder.id),
        })),
    }));
    return { text: JSON.stringify(told) };
  },
});
