import {
  Markdown,
  Button,
  Icon,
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
import { ApiError, call, type TeamJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Held, Lately, Made, Now } from '../agents/index.ts';
import { Documents } from '../files/index.ts';
import { GoalsIn, SetGoal, useGoalsIn } from '../goals/index.ts';
import { Skills } from '../skills/index.ts';
import { Tools } from '../tools/index.ts';
import { PlaceTalk } from '../talks/index.ts';
import { TeamBoards } from '../views/index.ts';
import { TeamForm, useTeamSave } from './form.tsx';
import { MemberCard, WhoLink } from './member.tsx';
import { Aim, AimForm } from './objective.tsx';
import { GiveLink, Roles, type SaveTeam } from './roles.tsx';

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
  const { me } = useCompany();
  // What a team says is for the team.
  const inIt = team.definition.members.some((m) => m.id === me.id);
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
  return show || !inIt ? (
    <One team={team} which={inIt && which} />
  ) : (
    <PlaceTalk
      of={{
        kind: 'team',
        id: team.id,
        name: team.definition.name,
        purpose: team.definition.purpose,
        talk: team.talk,
      }}
      head={which}
    />
  );
}

/** A team: who is in it, what it does now, what it shares and what it made. */
function One({ team, which }: { team: TeamJ; which: ReactNode }) {
  const { id: company, mayManage, mayWork, me } = useCompany();
  /** Who leads it shapes it. Who is in it, and where it stands, is for who manages. */
  const mayShape = mayManage || (mayWork && team.definition.lead === me.id);
  const { all, isIn, who, teams, work } = useTeam();
  const inIt = isIn(team, me.id);
  const place = { kind: 'team', id: team.id } as const;
  const goals = useGoalsIn(place);
  const go = useNavigate();
  const [editing, edit] = useState(false);
  const [aiming, aim] = useState(false);
  const [removing, remove] = useState(false);
  const save = useTeamSave();
  const gone = useDo<void>((path) => call('DELETE', `${path}/teams/${team.id}`), {
    then: ['work', 'files'],
  });
  const { name, purpose, skills, objective, lead, roles } = team.definition;
  const change: SaveTeam = (next) =>
    save.mutateAsync({ id: team.id, definition: { ...team.definition, ...next } });
  const held = work!.attributions.filter((a) => a.team === team.id);
  const above = teams.find((g) => g.id === team.parent);
  const below = teams.filter((g) => g.parent === team.id);
  const members = all.filter((w) => isIn(team, w.id));
  const without = members.filter((w) => !roles.some((r) => r.who === w.id));
  const leader = who(lead);
  const agents = members.filter((w) => w.kind === 'agent').map((w) => w.id);
  return (
    <>
      <PageHead title={name}>
        {which}
        {mayShape && (
          <Button icon="pen" onClick={() => edit(true)}>
            {t('change')}
          </Button>
        )}
        {mayManage && <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />}
      </PageHead>
      <div className="sc">
        <div className="tm">
          <header className="tm-top">
            <div>
              {purpose && <Markdown text={purpose} hand />}
              {(leader || above || below.length > 0) && (
                <p className="tm-by">
                  {leader && (
                    <span>
                      <Face who={leader} size={22} />
                      <span>
                        <WhoLink who={leader} />, {t('leads').toLowerCase()}
                      </span>
                    </span>
                  )}
                  {above && (
                    <span>
                      <Icon name="up" size={14} />
                      <span>
                        {t('depends_on')} <TeamLink team={above} />
                      </span>
                    </span>
                  )}
                  {below.length > 0 && (
                    <span>
                      <Icon name="down" size={14} />
                      <span>
                        {t('teams_below', { n: below.length })}{' '}
                        {below.map((g, i) => (
                          <span key={g.id}>
                            {i > 0 && ', '}
                            <TeamLink team={g} />
                          </span>
                        ))}
                      </span>
                    </span>
                  )}
                </p>
              )}
            </div>
            {(objective || (goals?.length === 0 && (mayShape || inIt))) && (
              <Part
                level="h2"
                title={t('objective')}
                action={
                  objective &&
                  mayShape && (
                    <IconButton
                      small
                      icon="pen"
                      name={t('change_objective')}
                      onClick={() => aim(true)}
                    />
                  )
                }
              >
                {objective ? <Aim of={objective} /> : <p className="tx">{t('no_objective')}</p>}
                <SetGoal of={place} old={!!objective} may={mayShape} />
              </Part>
            )}
            {!!goals?.length && (
              <div className="gl-wide">
                <GoalsIn of={place} may={mayShape} title={t('nav_goals')} />
              </div>
            )}
          </header>
          <div className="tm-main">
            <Roles team={team} held={held} save={change} may={mayShape} />
            {(without.length > 0 || !members.length) && (
              <Part
                level="h2"
                title={t(roles.length ? 'other_members' : 'members')}
                count={without.length}
              >
                {members.length ? (
                  <div className="mems">
                    {without.map((w) => (
                      <MemberCard key={w.id} who={w} />
                    ))}
                  </div>
                ) : (
                  <p className="tx">{t('no_member')}</p>
                )}
              </Part>
            )}
            <TeamBoards team={team.id} name={name} />
            {agents.length > 0 && <Now page agents={agents} />}
            <Documents page place={`team:${team.id}`} help={t('team_documents_tip')} />
            {agents.length > 0 && <Made page agents={agents} />}
          </div>
          <div className="tm-side">
            <Skills
              page
              may={mayShape}
              to={`team:${team.id}`}
              held={skills}
              help={t('team_skills_tip')}
            />
            <Tools page to={{ kind: 'team', id: team.id, name }} />
            <Held
              page
              of={held.filter((a) => !roles.some((r) => r.id === a.role))}
              action={
                mayManage && !roles.length && members.length > 0 && <GiveLink team={team.id} />
              }
            />
            {agents.length > 0 && <Lately page agents={agents} />}
          </div>
        </div>
      </div>
      {aiming && (
        <AimForm
          may={mayShape}
          of={objective}
          onClose={() => aim(false)}
          onSave={(next) => change({ objective: next })}
        />
      )}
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

function TeamLink({ team }: { team: TeamJ }) {
  const { id: company } = useCompany();
  return (
    <Link
      className="lnk"
      to="/c/$company/teams/$team"
      params={{ company, team: team.id }}
      search={{ show: 'about' }}
    >
      {team.definition.name}
    </Link>
  );
}
