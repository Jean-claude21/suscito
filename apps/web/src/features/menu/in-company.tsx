import type { IconName } from '@kete/ui';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { TeamForm } from '../teams/index.ts';
import { Line, Set } from './line.tsx';
import { useRows } from './pins.ts';
import { narrow, useHere } from './places.ts';
import { Add } from './second-bar.tsx';

/** Who is here, how the work goes, and what the company knows. */
export function InCompany() {
  const { id: company, mayManage } = useCompany();
  const { teams } = useTeam();
  const rows = useRows();
  const go = useNavigate();
  const [making, make] = useState(false);
  const { page, which } = useHere();
  const line = (icon: IconName, name: string, at: string, on = page === at) => (
    <Line row={{ name, face: { icon }, to: `/c/${company}/${at}` }} on={on} />
  );
  return (
    <div className="in2">
      <Set>
        {line('users', t('people_and_agents'), 'teams', page === 'teams' && !which)}
        {line('map', t('nav_diagram'), 'diagram')}
      </Set>
      {(teams.length > 0 || mayManage) && (
        <Set
          title={t('nav_teams')}
          add={mayManage && <Add name={t('new_team')} onClick={() => make(true)} />}
        >
          {teams.map((g) => {
            const { n: _, ...row } = rows.team(g.id)!;
            return <Line key={g.id} row={{ ...row, search: { show: 'about' } }} star />;
          })}
        </Set>
      )}
      <Set title={t('company_memory')}>
        {line('file', t('nav_files'), 'files')}
        {line('brain', t('memory'), 'memory')}
      </Set>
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
    </div>
  );
}

export function Company() {
  const { id: company } = useCompany();
  return narrow() ? null : <Navigate to="/c/$company/teams" params={{ company }} replace />;
}
