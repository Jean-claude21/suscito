import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCompany } from '../../shared/api.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';

/** Leads to the conversation one has with them; to nothing for oneself. */
export function WhoLink({
  who,
  className = 'lnk',
  children = who.name,
}: {
  who: Who;
  className?: string;
  children?: ReactNode;
}) {
  const { id: company, me } = useCompany();
  if (who.id === me.id)
    return <span className={className === 'lnk' ? '' : className}>{children}</span>;
  return who.kind === 'agent' ? (
    <Link className={className} to="/c/$company/agents/$agent" params={{ company, agent: who.id }}>
      {children}
    </Link>
  ) : (
    <Link
      className={className}
      to="/c/$company/people/$person"
      params={{ company, person: who.id }}
    >
      {children}
    </Link>
  );
}

/** Someone, with what they do here and what they are at now. */
export function MemberCard({ who }: { who: Who }) {
  const { placesOf, placeText } = useTeam();
  const own = who.kind === 'agent' && who.agent.definition.role;
  const does = placesOf(who.id).some((p) => p.roles.length)
    ? placeText(who.id)
    : own || placeText(who.id);
  return (
    <WhoLink who={who} className="mem">
      <Face who={who} size={40} />
      <span>
        <b>{who.name}</b>
        {does && <i>{does}</i>}
        <i className={who.kind === 'agent' ? `m-${who.mood}` : ''}>{moodText(who)}</i>
      </span>
    </WhoLink>
  );
}
