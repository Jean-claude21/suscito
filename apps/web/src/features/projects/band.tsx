import { IconButton } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Aim } from '../teams/index.ts';
import { ProjectForm } from './form.tsx';

/** Under the drawing of the company: what crosses the teams. One chosen lights those it gathers. */
export function ProjectBand({
  picked,
  onPick,
}: {
  picked: string | null;
  onPick(id: string): void;
}) {
  const { id: company, mayManage } = useCompany();
  const { work, who } = useTeam();
  const go = useNavigate();
  const [making, make] = useState(false);
  const going = work!.projects.filter((p) => !p.definition.ended);
  if (!going.length && !mayManage) return null;
  return (
    <section className="prj-band">
      <header>
        <h2>{t('projects')}</h2>
        {mayManage && (
          <IconButton small icon="plus" name={t('new_project')} onClick={() => make(true)} />
        )}
      </header>
      {going.length ? (
        <div>
          {going.map(({ id, definition: d }) => (
            <button
              key={id}
              type="button"
              className={picked === id ? 'on' : ''}
              aria-pressed={picked === id}
              onClick={() => onPick(id)}
            >
              <span className="prj-top">
                <b>{d.name}</b>
                <span>
                  {d.members.slice(0, 6).map((m) => (
                    <Face key={m.id} who={who(m.id)} size={22} />
                  ))}
                </span>
              </span>
              <Aim of={d.objective} />
            </button>
          ))}
        </div>
      ) : (
        <p className="tx">{t('no_project')}</p>
      )}
      {making && (
        <ProjectForm
          onClose={() => make(false)}
          onSaved={(p) =>
            void go({ to: '/c/$company/projects/$project', params: { company, project: p.id } })
          }
        />
      )}
    </section>
  );
}
