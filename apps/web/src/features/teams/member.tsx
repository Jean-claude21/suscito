import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { Face, moodText, type Who } from '../../shared/team.tsx';

/** Someone of the team. An agent opens on its conversation. */
export function MemberCard({ who }: { who: Who }) {
  const { id: company } = useCompany();
  const inside = (
    <>
      <Face who={who} size={40} />
      <span>
        <b>{who.name}</b>
        {who.kind === 'agent' && who.agent.definition.role && <i>{who.agent.definition.role}</i>}
        <i className={who.kind === 'agent' ? `m-${who.mood}` : ''}>{moodText(who)}</i>
      </span>
    </>
  );
  return who.kind === 'agent' ? (
    <Link className="mem" to="/c/$company/agents/$agent" params={{ company, agent: who.id }}>
      {inside}
    </Link>
  ) : (
    <div className="mem">{inside}</div>
  );
}
