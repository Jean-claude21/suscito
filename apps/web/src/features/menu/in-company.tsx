import { Icon, type IconName } from '@kete/ui';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { useTeam } from '../../shared/team.tsx';
import { ProjectForm } from '../projects/index.ts';
import { TeamForm } from '../teams/index.ts';
import { Line, Set } from './line.tsx';
import { useRows } from './pins.ts';
import { narrow, useHere } from './places.ts';
import { Add } from './line.tsx';

/** Who is here, how the work goes, and what the company knows. */
export function InCompany() {
  const { id: company, mayManage } = useCompany();
  const { teams, work, alone, loaded } = useTeam();
  // Until it is known, neither is shown: nothing comes to leave at once.
  const several = loaded && !alone;
  const { seesCases } = useMay();
  const going = (work?.projects ?? []).filter((p) => !p.definition.ended);
  const rows = useRows();
  const go = useNavigate();
  const [making, make] = useState<'team' | 'project' | null>(null);
  const { page, which } = useHere();
  const line = (icon: IconName, name: string, at: string, on = page === at) => (
    <Line row={{ name, face: { icon }, to: `/c/${company}/${at}` }} on={on} />
  );
  return (
    <div className="in2">
      <Set>
        {several && line('map', t('nav_organisation'), 'diagram')}
        {line('flag', t('nav_goals'), 'objectives')}
        {line('users', t('people_and_agents'), 'teams', page === 'teams' && !which)}
        {seesCases && line('folder', t('nav_cases'), 'cases')}
        {mayManage && line('columns', t('company_models'), 'models')}
      </Set>
      {alone && mayManage && (
        <Set>
          <button type="button" className="nv" onClick={() => make('team')}>
            <Icon name="plus" />
            <span>{t('create_team')}</span>
          </button>
        </Set>
      )}
      {several && (teams.length > 0 || mayManage) && (
        <Set
          title={t('nav_teams')}
          add={mayManage && <Add name={t('new_team')} onClick={() => make('team')} />}
        >
          {teams.map((g) => {
            const row = { ...rows.team(g.id)!, n: 0, search: { show: 'about' } };
            return <Line key={g.id} row={row} star />;
          })}
        </Set>
      )}
      {(going.length > 0 || mayManage) && (
        <Set
          title={t('projects')}
          add={mayManage && <Add name={t('new_project')} onClick={() => make('project')} />}
        >
          {going.map((p) => (
            <Line key={p.id} row={rows.project(p.id)!} star />
          ))}
        </Set>
      )}
      <Set title={t('company_memory')}>
        {line('file', t('nav_files'), 'files')}
        {line('brain', t('memory'), 'memory')}
        {line('clock', t('nav_history'), 'history')}
      </Set>
      {making === 'project' && (
        <ProjectForm
          onClose={() => make(null)}
          onSaved={(p) =>
            void go({ to: '/c/$company/projects/$project', params: { company, project: p.id } })
          }
        />
      )}
      {making === 'team' && (
        <TeamForm
          onClose={() => make(null)}
          onSaved={(g) =>
            void go({
              to: '/c/$company/teams/$team',
              params: { company, team: g.id },
              search: { show: 'about' },
            })
          }
        />
      )}
    </div>
  );
}

export function Company() {
  const { id: company } = useCompany();
  const { loaded, alone } = useTeam();
  if (narrow() || !loaded) return null;
  return (
    <Navigate to={`/c/$company/${alone ? 'objectives' : 'diagram'}`} params={{ company }} replace />
  );
}
