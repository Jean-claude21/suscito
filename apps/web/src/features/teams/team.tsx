import { Button, IconButton, Loading, PageHead, Part, Problem, Seg, Sure } from '@kete/ui';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError, call, type TeamJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { Documents, Held, Lately, Made, Now, Skills } from '../agents/index.ts';
import { TeamTalk } from '../talks/index.ts';
import { TeamBoards } from '../views/index.ts';
import { TeamForm, useTeamSave } from './form.tsx';
import { MemberCard } from './member.tsx';

export function Team() {
  const { team: id } = useParams({ strict: false }) as { team: string };
  const { teams, loaded } = useTeam();
  if (!loaded) return <Loading />;
  const found = teams.find((g) => g.id === id);
  if (!found) return <Problem error={new ApiError('team_unknown', 404)} />;
  return <Shown key={id} team={found} />;
}

/** A team talks, and a team is: two faces of the same page. */
function Shown({ team }: { team: TeamJ }) {
  const { show } = useSearch({ strict: false }) as { show?: 'about' };
  const go = useNavigate();
  const which = (
    <Seg
      small
      name={team.definition.name}
      value={show ?? 'talk'}
      onChange={(next) => void go({ to: '.', search: next === 'about' ? { show: next } : {} })}
      options={[
        ['talk', t('conversation')],
        ['about', t('the_team')],
      ]}
    />
  );
  return show ? (
    <One team={team} which={which} />
  ) : (
    <TeamTalk team={{ ...team.definition, id: team.id, talk: team.talk }} head={which} />
  );
}

/** A team: who is in it, what it does now, what it shares and what it made. */
function One({ team, which }: { team: TeamJ; which: ReactNode }) {
  const { id: company, mayManage } = useCompany();
  const { all, isIn } = useTeam();
  const go = useNavigate();
  const [editing, edit] = useState(false);
  const [removing, remove] = useState(false);
  const save = useTeamSave();
  const gone = useDo<void>((path) => call('DELETE', `${path}/teams/${team.id}`), {
    then: ['work', 'files'],
  });
  const { name, purpose, skills } = team.definition;
  const members = all.filter((w) => isIn(team, w.id));
  const agents = members.filter((w) => w.kind === 'agent').map((w) => w.id);
  return (
    <>
      <PageHead title={name}>
        {which}
        {mayManage && (
          <>
            <Button icon="pen" onClick={() => edit(true)}>
              {t('change')}
            </Button>
            <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />
          </>
        )}
      </PageHead>
      <div className="sc">
        <div className="tm">
          {purpose && <p className="lead">{purpose}</p>}
          <div className="tm-main">
            <Part level="h2" title={t('members')} count={members.length}>
              {members.length ? (
                <div className="mems">
                  {members.map((w) => (
                    <MemberCard key={w.id} who={w} />
                  ))}
                </div>
              ) : (
                <p className="tx">{t('no_member')}</p>
              )}
            </Part>
            <TeamBoards team={team.id} name={name} />
            {agents.length > 0 && <Now page agents={agents} />}
            <Documents page place={`team:${team.id}`} help={t('team_documents_tip')} />
            {agents.length > 0 && <Made page agents={agents} />}
          </div>
          <div className="tm-side">
            <Skills
              page
              skills={skills}
              help={t('team_skills_tip')}
              onSave={(next) =>
                save.mutateAsync({ id: team.id, definition: { ...team.definition, skills: next } })
              }
            />
            <Held page holders={members.map((w) => w.id)} />
            {agents.length > 0 && <Lately page agents={agents} />}
          </div>
        </div>
      </div>
      {editing && <TeamForm team={team} onClose={() => edit(false)} />}
      {removing && (
        <Sure
          title={t('delete_team', { name })}
          text={t('delete_team_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/teams', params: { company } }),
            })
          }
        />
      )}
    </>
  );
}
