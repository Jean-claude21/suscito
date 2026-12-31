import { Icon } from '@kete/ui';
import type { ReactNode } from 'react';
import type { TalkJ } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';
import { AgentAbout, Held, Places } from '../agents/index.ts';
import { GoalsOf } from '../goals/index.ts';
import { RecordLink } from '../base/index.ts';
import { InTalk } from './members.tsx';

/** Who a conversation is with: at its head, and beside it. */
export interface Around {
  face: ReactNode;
  name: string;
  note: ReactNode;
  about: ReactNode;
}
export type AgentWho = Who & { kind: 'agent' };

export const aroundAgent = (agent: AgentWho, talk?: string): Around => ({
  face: <Face who={agent} size={34} />,
  name: agent.name,
  note: moodText(agent),
  about: <AgentAbout key={agent.id} agent={agent} talk={talk} />,
});
/** Who may read it, said where one writes. */
const Reach = ({ open, text }: { open?: boolean; text: string }) => (
  <>
    <Icon name={open ? 'users' : 'lock'} size={12} /> {text}
  </>
);
export const aroundPerson = (person: Who): Around => ({
  face: <Face who={person} size={34} />,
  name: person.name,
  note: <Reach text={t('between_you')} />,
  about: <About person={person} />,
});

/** What surrounds a conversation that is there. Nothing when who it was with is gone. */
export function useAround(talk: TalkJ | undefined): Around | undefined {
  const { agents } = useTeam();
  const as = useTalkAs();
  if (!talk) return undefined;
  if (talk.agent) {
    const agent = agents.find((a) => a.id === talk.agent);
    return agent && aroundAgent(agent, talk.id);
  }
  const { kind, name, others, face } = as(talk);
  if (kind === 'person') return others[0] && aroundPerson(others[0]);
  return {
    face: face(34),
    name,
    note:
      talk.channel === 'news' ? (
        talk.about || <Reach open text={t('all_read')} />
      ) : talk.channel ? (
        talk.about || <Reach text={t('n_in_talk', { n: others.length + 1 })} />
      ) : kind === 'team' || kind === 'project' || kind === 'record' ? (
        <Reach text={t('team_may_read')} />
      ) : (
        <Reach text={t('n_in_talk', { n: others.length + 1 })} />
      ),
    about: (
      <>
        {talk.record && (
          <p>
            <RecordLink id={talk.record} />
          </p>
        )}
        <InTalk talk={talk} />
      </>
    ),
  };
}

function About({ person }: { person: Who }) {
  const { work } = useTeam();
  const held = work!.attributions.filter((a) => a.definition.holder.id === person.id);
  return (
    <>
      <div className="who">
        <p>{moodText(person)}</p>
      </div>
      <Places id={person.id} />
      <GoalsOf id={person.id} />
      {held.length > 0 && <Held of={held} />}
    </>
  );
}
