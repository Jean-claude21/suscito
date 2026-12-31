import { Icon, Part } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';

/** The teams someone is in, and what they do in each. */
export function Places({ id, page }: { id: string; page?: boolean }) {
  const { id: company } = useCompany();
  const { placesOf } = useTeam();
  const places = placesOf(id);
  if (!places.length) return null;
  return (
    <Part title={t('nav_teams')} level={page ? 'h2' : 'h3'}>
      <div className="lines">
        {places.map(({ team, roles, leads }) => (
          <Link
            key={team.id}
            className="line"
            to="/c/$company/teams/$team"
            params={{ company, team: team.id }}
            search={{ show: 'about' }}
          >
            <Icon name="users" />
            <span>
              <b>{team.definition.name}</b>
              <i>{[...roles, ...(leads ? [t('leads')] : [])].join(', ') || t('member')}</i>
            </span>
          </Link>
        ))}
      </div>
    </Part>
  );
}
