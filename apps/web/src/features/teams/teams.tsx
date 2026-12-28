import { Button, Icon, Loading, PageHead } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { TeamForm } from './form.tsx';
import { MemberCard } from './member.tsx';

/** Everyone who works here: by team, then one by one. */
export function Teams() {
  const { id: company, mayManage } = useCompany();
  const team = useTeam();
  const go = useNavigate();
  const [making, make] = useState(false);
  if (!team.loaded) return <Loading />;
  const nameOf = (id: string | null) => team.teams.find((g) => g.id === id)?.definition.name;
  return (
    <>
      <PageHead title={t('people_and_agents')}>
        {mayManage && (
          <>
            <Link className="btn" to="/c/$company/agents/$agent" params={{ company, agent: 'new' }}>
              <Icon name="plus" size={15} />
              <span>{t('new_agent')}</span>
            </Link>
            <Button kind="pri" icon="plus" onClick={() => make(true)}>
              {t('new_team')}
            </Button>
          </>
        )}
      </PageHead>
      <div className="sc">
        <div className="col w">
          {team.teams.length ? (
            <div className="tms">
              {team.teams.map((g) => (
                <Link
                  key={g.id}
                  className="tmc"
                  to="/c/$company/teams/$team"
                  params={{ company, team: g.id }}
                >
                  <b>{g.definition.name}</b>
                  {g.definition.purpose && <p>{g.definition.purpose}</p>}
                  {(g.parent || g.definition.lead) && (
                    <i>
                      {[
                        team.who(g.definition.lead) &&
                          t('led_by', { name: team.who(g.definition.lead)!.name }),
                        nameOf(g.parent) && `${t('depends_on')} ${nameOf(g.parent)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </i>
                  )}
                  <span className="hus">
                    {team.all
                      .filter((w) => team.isIn(g, w.id))
                      .slice(0, 8)
                      .map((w) => (
                        <Face key={w.id} who={w} size={26} />
                      ))}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="lead">{t('no_team')}</p>
          )}
          {team.agents.length > 0 && (
            <>
              <h2>{t('agents')}</h2>
              <div className="mems">
                {team.agents.map((w) => (
                  <MemberCard key={w.id} who={w} />
                ))}
              </div>
            </>
          )}
          <h2>{t('people')}</h2>
          <div className="mems">
            {team.people.map((w) => (
              <MemberCard key={w.id} who={w} />
            ))}
          </div>
        </div>
      </div>
      {making && (
        <TeamForm
          onClose={() => make(false)}
          onSaved={(g) =>
            void go({
              to: '/c/$company/teams/$team',
              params: { company, team: g.id },
              search: { show: 'about' },
            })
          }
        />
      )}
    </>
  );
}
