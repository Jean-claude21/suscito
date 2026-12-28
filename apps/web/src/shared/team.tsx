import {
  type AgentJ,
  type Member,
  type TeamJ,
  useCompany,
  useMembers,
  useRequests,
  useWork,
} from './api.ts';
import { has, type Key, t } from '../i18n/index.ts';
import { AgentFace, type Mood, PersonFace } from './face.tsx';

export type Who =
  | { kind: 'agent'; id: string; name: string; look: number; mood: Mood; agent: AgentJ }
  | { kind: 'person'; id: string; name: string; you: boolean; member: Member };

export const label = (name: string) => {
  const words = name.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const known = (key: string): Key | null => (has(key) ? key : null);
/** A tool of a service is called by the service and its own name. */
export const actionName = (name: string, input: Record<string, unknown> = {}) => {
  if (typeof input.service === 'string') return `${input.service} : ${String(input.tool)}`;
  const key = known(`action_${name}`);
  return key ? t(key) : label(name);
};

/** The agents and the people of the company, and what each does now. */
export function useTeam() {
  const { me } = useCompany();
  const { data: work } = useWork();
  const { data: members } = useMembers();
  const { data: requests } = useRequests();

  const agents = (work?.agents ?? []).map((agent): Who & { kind: 'agent' } => ({
    kind: 'agent',
    id: agent.id,
    name: agent.definition.name,
    look: agent.rank,
    agent,
    mood: work!.busy.some((b) => b.agent === agent.id && b.running)
      ? 'work'
      : requests?.some((r) => r.agent === agent.id)
        ? 'wait'
        : 'sleep',
  }));
  const people = (members ?? []).map((member): Who & { kind: 'person' } => ({
    kind: 'person',
    id: member.id,
    name: member.name,
    you: member.id === me.id,
    member,
  }));
  const all: Who[] = [...agents, ...people];
  const who = (id: string | null | undefined) => all.find((w) => w.id === id);

  /** How people call a fact: its title, or what the application itself publishes. */
  function factName(name: string): string {
    const from = work?.attributions.find((a) => a.definition.result.fact === name);
    if (from) return from.definition.result.title || label(name);
    const own = known(`fact_${name}`);
    return own ? t(own) : label(name);
  }
  /** Facts that come from no attribution: what enters, and what an action became. */
  const outsideFacts = [
    'message',
    ...(work?.actions ?? []).filter((a) => !a.inner).map((a) => `${a.name}_done`),
  ];
  const nameOf = (actor: { kind: string; id: string }) =>
    actor.kind === 'system' ? 'Suscito' : (who(actor.id)?.name ?? t('someone_gone'));

  /** Where someone is, and what they do there. */
  const placesOf = (id: string) =>
    (work?.teams ?? [])
      .filter((g) => isIn(g, id))
      .map((team) => ({
        team,
        roles: team.definition.roles.filter((r) => r.who === id).map((r) => r.name),
        leads: team.definition.lead === id,
      }));
  /** The projects still going they take part in. */
  const projectsOf = (id: string) =>
    (work?.projects ?? []).flatMap((project) => {
      const d = project.definition;
      const as = d.members.find((m) => m.id === id);
      return as && !d.ended ? [{ project, part: as.part, leads: d.lead === id }] : [];
    });
  /** The same in a few words: `Proofreads, Contents`. */
  const placeText = (id: string) =>
    placesOf(id)
      .map(({ team, roles }) => [...roles, team.definition.name].join(', '))
      .join(' · ');
  const isIn = (team: TeamJ, id: string) => team.definition.members.some((m) => m.id === id);

  return {
    agents,
    teams: work?.teams ?? [],
    isIn,
    placesOf,
    placeText,
    projectsOf,
    people,
    all,
    who,
    nameOf,
    factName,
    outsideFacts,
    work,
    loaded: !!work && !!members,
  };
}
export type Team = ReturnType<typeof useTeam>;

export const moodText = (w: Who) =>
  w.kind === 'agent' ? t(`mood_${w.mood}`) : w.you ? t('you') : t(`role_${w.member.role}`);

export function Face({
  who,
  size = 32,
  awake,
}: {
  who: Who | undefined;
  size?: number;
  awake?: boolean;
}) {
  if (!who) return <PersonFace name="?" size={size} />;
  return who.kind === 'person' ? (
    <PersonFace name={who.name} size={size} />
  ) : (
    <AgentFace look={who.look} size={size} mood={awake ? 'work' : who.mood} />
  );
}
