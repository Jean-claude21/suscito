import { Icon, Loading, Seg } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { WhoLink } from './member.tsx';

type Kind = 'all' | 'person' | 'agent';

/** Everyone who works here: what each does, in which teams and projects, and what they are at now. */
export function Teams() {
  const { id: company, mayManage } = useCompany();
  const { loaded, people, agents } = useTeam();
  const [kind, show] = useState<Kind>('all');
  if (!loaded) return <Loading />;
  return (
    <>
      <header className="ph">
        <h1>{t('people_and_agents')}</h1>
        <Seg
          name={t('show_whom')}
          value={kind}
          onChange={show}
          options={[
            ['all', t('all_of_them')],
            ['person', t('people')],
            ['agent', t('agents')],
          ]}
        />
        <div className="acts">
          {mayManage && (
            <Link className="btn" to="/c/$company/agents/$agent" params={{ company, agent: 'new' }}>
              <Icon name="plus" size={15} />
              <span>{t('new_agent')}</span>
            </Link>
          )}
        </div>
      </header>
      <div className="sc">
        <div className="who-t" role="table" aria-label={t('people_and_agents')}>
          <div role="row" className="who-h">
            {(['who_name', 'who_roles', 'projects', 'who_now'] as const).map((key) => (
              <span key={key} role="columnheader">
                {t(key)}
              </span>
            ))}
          </div>
          {[...people, ...agents]
            .filter((w) => kind === 'all' || w.kind === kind)
            .map((w) => (
              <One key={w.id} who={w} />
            ))}
        </div>
      </div>
    </>
  );
}

function One({ who }: { who: Who }) {
  const { id: company } = useCompany();
  const { placesOf, projectsOf } = useTeam();
  const role = who.kind === 'agent' ? who.agent.definition.role : '';
  const places = placesOf(who.id);
  return (
    <div role="row">
      <span role="cell" className="who-n">
        <Face who={who} size={34} />
        <span>
          <b>
            <WhoLink who={who} />
          </b>
          <i>{t(who.kind === 'agent' ? 'agent' : 'person')}</i>
        </span>
      </span>
      <span role="cell">
        {places.map(({ team, roles, leads }) => (
          <span key={team.id} className="who-p">
            {roles.length > 0 && <b>{roles.join(', ')}</b>}
            <Link
              className="lnk"
              to="/c/$company/teams/$team"
              params={{ company, team: team.id }}
              search={{ show: 'about' }}
            >
              {team.definition.name}
            </Link>
            {leads && <i>{t('leads').toLowerCase()}</i>}
          </span>
        ))}
        {!places.length && <span className="tx">{role || t('no_team_yet')}</span>}
      </span>
      <span role="cell">
        {projectsOf(who.id).map(({ project, part, leads }) => (
          <span key={project.id} className="who-p">
            {part && <b>{part}</b>}
            <Link
              className="lnk"
              to="/c/$company/projects/$project"
              params={{ company, project: project.id }}
            >
              {project.definition.name}
            </Link>
            {leads && <i>{t('leads').toLowerCase()}</i>}
          </span>
        ))}
      </span>
      <span role="cell" className={who.kind === 'agent' ? `m-${who.mood}` : ''}>
        {who.kind === 'agent' && moodText(who)}
      </span>
    </div>
  );
}
