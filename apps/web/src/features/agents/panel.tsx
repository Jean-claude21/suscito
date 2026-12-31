import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { BriefingPart } from '../briefings/index.ts';
import { Documents } from '../files/index.ts';
import { GoalsOf } from '../goals/index.ts';
import { MemoryPart } from '../memory/index.ts';
import { Places } from './places.tsx';
import { Skills } from '../skills/index.ts';
import type { AgentWho } from './forms.tsx';
import { Held, Lately, Made, Now } from './parts.tsx';

/** Who an agent is, what it knows and what it does: beside the conversation, without leaving it. */
export function AgentAbout({
  agent,
  talk,
}: {
  agent: AgentWho;
  /** The conversation it stands beside. */
  talk?: string | undefined;
}) {
  const { id: company } = useCompany();
  const { work } = useTeam();
  const { definition: d } = agent.agent;
  const teams = work!.teams.filter((x) => x.definition.members.some((m) => m.id === agent.id));
  return (
    <>
      <div className="who">
        {d.role && <p>{d.role}</p>}
        <Link
          className="lnk"
          to="/c/$company/agents/$agent"
          params={{ company, agent: agent.id }}
          search={{ show: 'sheet' }}
        >
          {t('see_sheet')}
        </Link>
      </div>
      <Places id={agent.id} />
      <GoalsOf id={agent.id} />
      <Now agents={[agent.id]} talk={talk} />
      <BriefingPart agent={agent} />
      <Documents
        place={`agent:${agent.id}`}
        inherited={teams.map((x) => ({ id: x.id, name: x.definition.name }))}
        help={t('documents_tip', { name: agent.name })}
      />
      <Skills
        to={`agent:${agent.id}`}
        held={d.skills}
        inherited={teams.map((x) => x.definition)}
        help={t('skills_tip')}
      />
      <MemoryPart agent={agent} />
      <Held of={work!.attributions.filter((a) => a.definition.holder.id === agent.id)} />
      <Made agents={[agent.id]} />
      <Lately agents={[agent.id]} kind="talk" />
    </>
  );
}
