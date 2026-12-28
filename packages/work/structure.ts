// How the organisation is made, told to an agent: who does what, who leads, what each team aims at.
import type { Scoped } from '@kete/core';
import type { Objective } from './domain.ts';
import type { HeldAttribution } from './model.ts';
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

/** What a member reads of its own team, before its skills. */
export async function tellTeams(
  tx: Scoped,
  work: Work,
  mine: Team[],
  me: string,
): Promise<string[]> {
  if (!mine.length) return [];
  const all = await work.teams(tx);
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
      ...theirs.map((r) => `Your role in it: ${r.name}.${r.does ? ` ${r.does}` : ''}`),
      team.lead && nameOf(team.lead) ? `Led by: ${nameOf(team.lead)}.` : '',
      others.length ? `With you: ${others.join(', ')}.` : '',
      duties.length
        ? `Who answers for what: ${duties
            .map((a) => `${a.definition.name}: ${nameOf(a.definition.holder.id) ?? 'no one'}`)
            .join('; ')}.`
        : '',
      ...team.skills.map((s) => `## ${s.name}\n${s.text}`),
    ]
      .filter(Boolean)
      .join('\n');
  });
}

/** The whole of it, asked for when it is needed. */
export const structureTools = (work: Work): ToolExtras => ({
  list: () => [
    {
      name: 'list_teams',
      description:
        'Tells how the organisation is made: each team, the one above it, who leads it, its roles and who holds them, what it aims at, and who answers for what. Call it to know whom to turn to.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
  async call(tx) {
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
