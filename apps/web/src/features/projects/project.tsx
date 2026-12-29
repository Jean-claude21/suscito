import {
  Markdown,
  Button,
  IconButton,
  Loading,
  PageHead,
  Part,
  Problem,
  Seg,
  Sure,
} from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError, call, type ProjectJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { PlaceTalk } from '../talks/index.ts';
import { GoalsIn, SetGoal, useGoalsIn } from '../goals/index.ts';
import { Aim, WhoLink } from '../teams/index.ts';
import { ProjectForm, useProjectSave } from './form.tsx';
import { ProjectPages } from './pages.tsx';
import { type SaveProject, Steps } from './steps.tsx';

export function Project() {
  const { project: id } = useParams({ strict: false }) as { project: string };
  const { work, loaded } = useTeam();
  if (!loaded) return <Loading />;
  const found = work!.projects.find((p) => p.id === id);
  if (!found) return <Problem error={new ApiError('project_unknown', 404)} />;
  return <Shown key={id} project={found} />;
}

/** A project is, and those who are in it talk: two faces of the same page. */
function Shown({ project }: { project: ProjectJ }) {
  const { me } = useCompany();
  const { definition: d, id, talk } = project;
  const inIt = d.members.some((m) => m.id === me.id);
  const { show } = useSearch({ strict: false }) as { show?: 'talk' };
  const go = useNavigate();
  const which = inIt && (
    <Seg
      small
      name={d.name}
      value={show ?? 'about'}
      onChange={(next) => void go({ to: '.', search: next === 'talk' ? { show: next } : {} })}
      options={[
        ['talk', t('conversation')],
        ['about', t('the_project')],
      ]}
    />
  );
  return show && inIt ? (
    <PlaceTalk of={{ kind: 'project', id, name: d.name, purpose: d.why, talk }} head={which} />
  ) : (
    <One project={project} which={which} />
  );
}

/** What is aimed at, what comes next, and who does it, from whichever team. */
function One({ project, which }: { project: ProjectJ; which: ReactNode }) {
  const { id: company, mayManage, mayWork, me } = useCompany();
  const { who, teams, isIn, placeText } = useTeam();
  const go = useNavigate();
  const [editing, edit] = useState(false);
  const [removing, remove] = useState(false);
  const saving = useProjectSave();
  const place = { kind: 'project', id: project.id } as const;
  const goals = useGoalsIn(place);
  const d = project.definition;
  const may = mayManage || (mayWork && d.lead === me.id);
  const save: SaveProject = (next) =>
    saving.mutateAsync({ id: project.id, definition: { ...d, ...next } });
  const gone = useDo<void>((path) => call('DELETE', `${path}/projects/${project.id}`), {
    then: ['work', 'menu'],
  });
  const gathered = teams
    .map((team) => ({ team, of: d.members.filter((m) => isIn(team, m.id)) }))
    .filter(({ of }) => of.length > 0);
  return (
    <>
      <PageHead title={d.name}>
        {which}
        {d.ended && <span className="ft">{t('project_over')}</span>}
        {may && (
          <>
            <Button
              busy={saving.isPending}
              onClick={() => void save({ ended: !d.ended }).catch(() => undefined)}
            >
              {t(d.ended ? 'reopen_project' : 'end_project')}
            </Button>
            <Button icon="pen" onClick={() => edit(true)}>
              {t('change')}
            </Button>
          </>
        )}
        {mayManage && <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />}
      </PageHead>
      <div className="sc">
        <div className="tm">
          <header className="tm-top">
            <Part level="h2" title={t('objective')}>
              {/* What is measured says where one is: the figure of the sentence would say otherwise. */}
              <Aim
                of={goals?.length ? { text: d.objective.text, now: 0, unit: '' } : d.objective}
              />
              {goals?.length === 0 && <SetGoal of={place} old may={may && !d.ended} />}
            </Part>
            {d.why && <Markdown text={d.why} hand />}
          </header>
          <div className="tm-main">
            <GoalsIn of={place} may={may && !d.ended} title={t('goals_of_project')} />
            <Steps project={project} may={may} save={save} />
          </div>
          <div className="tm-side">
            <ProjectPages project={project} may={may} save={save} />
            <Part level="h2" title={t('project_who')} count={d.members.length}>
              {d.members.length ? (
                <ul className="org-rs">
                  {d.members.map((m) => {
                    const w = who(m.id);
                    return (
                      w && (
                        <li key={m.id}>
                          <Face who={w} size={30} />
                          <span>
                            <b>
                              <WhoLink who={w} />
                              {d.lead === m.id && `, ${t('leads').toLowerCase()}`}
                            </b>
                            <i>{m.part || placeText(m.id)}</i>
                          </span>
                        </li>
                      )
                    );
                  })}
                </ul>
              ) : (
                <p className="tx">{t('nobody_yet')}</p>
              )}
            </Part>
            {gathered.length > 0 && (
              <Part level="h2" title={t('teams_gathered')}>
                <ul className="org-rs">
                  {gathered.map(({ team, of }) => (
                    <li key={team.id}>
                      <span>
                        <b>
                          <Link
                            className="lnk"
                            to="/c/$company/teams/$team"
                            params={{ company, team: team.id }}
                            search={{ show: 'about' }}
                          >
                            {team.definition.name}
                          </Link>
                        </b>
                        <i>{of.flatMap((m) => who(m.id)?.name ?? []).join(', ')}</i>
                      </span>
                    </li>
                  ))}
                </ul>
              </Part>
            )}
            {d.members.some((m) => m.kind === 'agent') && (
              <Part level="h2" title={t('project_agents')}>
                <p className="tx">{t('project_agents_tip')}</p>
              </Part>
            )}
          </div>
        </div>
      </div>
      {editing && <ProjectForm project={project} onClose={() => edit(false)} />}
      {removing && (
        <Sure
          title={t('delete_project', { name: d.name })}
          text={t('delete_project_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/diagram', params: { company } }),
            })
          }
        />
      )}
    </>
  );
}
