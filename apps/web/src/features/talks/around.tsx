import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { type TalkJ, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';
import { AgentAbout } from '../agents/index.ts';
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
      kind === 'team' || kind === 'record' ? (
        <Reach open text={t('all_may_read')} />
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
  const { id: company } = useCompany();
  const { teams, isIn } = useTeam();
  const mine = teams.filter((g) => isIn(g, person.id));
  return (
    <div className="who">
      <p>{moodText(person)}</p>
      {mine.length > 0 && (
        <p className="tx">
          {t('in_teams', { n: mine.length })}{' '}
          {mine.map((g, i) => (
            <span key={g.id}>
              {i > 0 && ', '}
              <Link className="lnk" to="/c/$company/teams/$team" params={{ company, team: g.id }}>
                {g.definition.name}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
