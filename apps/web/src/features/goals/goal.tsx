// One goal: where one is, where one should be, where it comes from, and what people say of it.
import { Button, Icon, IconButton, Loading, longDay, PageHead, Part, Sure } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError, call, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { short } from '../review/index.ts';
import { Answer, AnswerBack } from './answers.tsx';
import { BetsFor } from './bets.tsx';
import { Chart } from './chart.tsx';
import { CountedDialog } from './counted.tsx';
import {
  figure,
  type GoalJ,
  leadsTo,
  type PartName,
  type StoryJ,
  runs,
  target,
  useGoalDo,
  useGoals,
  useGoalStory,
  whole,
} from './data.ts';
import { GoalForm } from './form.tsx';
import { Back, GoalLink, StateTag } from './kit.tsx';

export function Goal() {
  const { goal: id } = useParams({ strict: false }) as { goal: string };
  const { show } = useSearch({ strict: false }) as { show?: 'edit' };
  const { loaded } = useTeam();
  const { data, error } = useGoals();
  if (!error && (!data || !loaded)) return <Loading />;
  const goal = data?.goals.find((g) => g.id === id);
  if (!goal)
    return (
      <>
        <PageHead title={t('nav_goals')} back={<Back />} />
        <div className="empty" role="alert">
          <p>
            {t(error instanceof ApiError && !error.status ? 'error_offline' : 'error_goal_unknown')}
          </p>
        </div>
      </>
    );
  return show && goal.may.change ? (
    <GoalForm key={id} was={goal} />
  ) : (
    <One key={id} goal={goal} all={data!.goals} today={data!.today} />
  );
}

function One({ goal: g, all, today }: { goal: GoalJ; all: GoalJ[]; today: string }) {
  const { id: company, me } = useCompany();
  const { who } = useTeam();
  const { data: story } = useGoalStory(g.id);
  const go = useNavigate();
  const [doing, act] = useState<'answer' | 'back' | 'remove' | PartName | null>(null);
  const pausing = useGoalDo<boolean>(
    (path, paused) => call('PUT', `${path}/goals/${g.id}/paused`, { paused }),
    false,
  );
  // One leaves first: what is said of it would be asked again, and is no longer there.
  const removing = useGoalDo<void>(async (path) => {
    await go({ to: '/c/$company/objectives', params: { company } });
    await call('DELETE', `${path}/goals/${g.id}`);
  }, false);
  const { definition: d, may, last, hands } = g;
  const asked = may.change && !!last && (last.how === 'if' || last.how === 'no');
  const hand = !d.count && hands.goal;
  const from = d.count
    ? t('goal_where_from')
    : hand
      ? t('goal_written_by', {
          name: who(hand.by)?.name ?? t('someone_gone'),
          day: longDay(hand.on),
        })
      : t('goal_to_write');
  return (
    <>
      <PageHead title={d.text} back={<Back />}>
        {may.say && !(last?.who === me.id) && (
          <Button icon="reply" onClick={() => act('answer')}>
            {t('answer')}
          </Button>
        )}
        {may.change && (
          <Button
            icon="pen"
            onClick={() =>
              void go({
                to: '/c/$company/objectives/$goal',
                params: { company, goal: g.id },
                search: { show: 'edit' },
              })
            }
          >
            {t('change')}
          </Button>
        )}
      </PageHead>
      <div className="sc">
        <div className="tm gl-p">
          <section className="gl-top">
            <div className="gl-big">
              <button
                type="button"
                className="gl-fig num"
                aria-label={t('goal_figure', { n: whole(g.now, d.unit) })}
                onClick={() => act('goal')}
              >
                {figure(g.now, d.unit)}
              </button>
              <span>
                <b>
                  {target(d)}, {t('aim_by', { day: longDay(d.by) })}
                </b>
                <button type="button" className="lnk" onClick={() => act('goal')}>
                  {from}
                </button>
              </span>
            </div>
            <p className="gl-st">
              <StateTag of={g} />
              <span>
                {[
                  runs(g) &&
                    g.standing.expected !== null &&
                    t('goal_expected_today', { n: figure(g.standing.expected, d.unit) }),
                  leadsTo(g) && `${leadsTo(g)}.`,
                  g.lost.includes('goal') && t('goal_lost'),
                ]
                  .filter(Boolean)
                  .join(' ')}
              </span>
            </p>
          </section>
          <div className="tm-main">
            {story && <Chart of={g} points={story.points} today={today} />}
            <BetsFor goal={g.id} open={!g.paused} />
            {!!story?.words.length && (
              <Part level="h2" title={t('goal_words')}>
                <ul className="gl-say">
                  {story.words.map((w, i) => (
                    <li key={i}>
                      <Face who={who(w.who)} size={28} />
                      <span>
                        <b>{who(w.who)?.name ?? t('someone_gone')}</b> <i>{longDay(w.at)}</i>
                        <p>
                          <b>{t(`goal_said_${w.how}`)}.</b> {w.text}
                        </p>
                      </span>
                    </li>
                  ))}
                </ul>
                {asked && (
                  <Button onClick={() => act('back')}>
                    {t('answer_to', { name: who(last.who)?.name ?? t('someone_gone') })}
                  </Button>
                )}
              </Part>
            )}
          </div>
          <Beside of={g} all={all} called={story?.called ?? null} onLook={act}>
            {may.change && (
              <div className="row">
                <Button
                  kind="gh"
                  icon={g.paused ? 'play' : 'pause'}
                  busy={pausing.isPending}
                  onClick={() => pausing.mutate(!g.paused)}
                >
                  {t(g.paused ? 'goal_resume' : 'goal_pause')}
                </Button>
                <IconButton icon="trash" name={t('delete')} onClick={() => act('remove')} />
              </div>
            )}
          </Beside>
        </div>
      </div>
      {doing === 'answer' && <Answer goal={g} onClose={() => act(null)} />}
      {doing === 'back' && <AnswerBack goal={g} onClose={() => act(null)} />}
      {(doing === 'goal' || doing === 'lever' || doing === 'guard') && (
        <CountedDialog goal={g} part={doing} onClose={() => act(null)} />
      )}
      {doing === 'remove' && (
        <Sure
          title={t('delete_goal')}
          text={t('delete_goal_tip')}
          action={t('delete')}
          onClose={() => act(null)}
          onYes={() => removing.mutate()}
        />
      )}
    </>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="gl-f">
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** What one controls, what must not be harmed, who answers for it, and what it is for. */
function Beside({
  of: g,
  all,
  called,
  onLook,
  children,
}: {
  of: GoalJ;
  all: GoalJ[];
  called: StoryJ['called'];
  onLook(part: PartName): void;
  children: ReactNode;
}) {
  const { id: company } = useCompany();
  const { who, teams, work } = useTeam();
  const { definition: d, place, lever, guard, lost } = g;
  const owner = who(d.owner);
  const up = all.find((o) => o.id === d.serves);
  const under = all.filter((o) => o.definition.serves === g.id);
  const project = work!.projects.find((p) => p.id === place.id);
  const team = teams.find((o) => o.id === place.id);
  const followed = (part: 'lever' | 'guard', now: number | null) => {
    const of = d[part]!;
    if (!of.count && of.bound === null) return null;
    return (
      <i>
        <button type="button" className="lnk" onClick={() => onLook(part)}>
          {lost.includes(part)
            ? t('goal_lost')
            : now === null
              ? t('goal_to_write')
              : t('goal_now', { n: whole(now, of.unit) })}
        </button>
        {of.bound !== null &&
          `, ${t(part === 'lever' ? 'goal_wanted' : d.guard!.side === 'most' ? 'goal_no_more' : 'goal_no_less', { n: whole(of.bound, of.unit) })}`}
      </i>
    );
  };
  return (
    <dl className="tm-side gl-side">
      {d.lever && (
        <Fact name={t('goal_lever')}>
          {d.lever.text}
          {followed('lever', lever)}
        </Fact>
      )}
      {d.guard && (
        <Fact name={t('goal_guard')}>
          {d.guard.text}
          {followed('guard', guard!.now)}
          {guard!.broken && (
            <span className="gl-s gl-wait">
              <Icon name="alert" size={14} />
              {t('goal_broken')}
            </span>
          )}
        </Fact>
      )}
      <Fact name={t('goal_owner')}>
        {owner ? (
          <span className="gl-o">
            <Face who={owner} size={24} />
            {owner.name}
          </span>
        ) : (
          t('goal_nobody')
        )}
      </Fact>
      <Fact name={t(d.kind === 'bold' ? 'goal_bold' : 'goal_firm')}>
        {t(d.kind === 'bold' ? 'goal_bold_tip' : 'goal_firm_tip')}
      </Fact>
      {place.kind === 'company' && <Fact name={t('goal_place')}>{t('review_whole')}</Fact>}
      {(team || project) && (
        <Fact name={t('goal_place')}>
          {team ? (
            <Link
              className="lnk"
              to="/c/$company/teams/$team"
              params={{ company, team: team.id }}
              search={{ show: 'about' }}
            >
              {team.definition.name}
            </Link>
          ) : (
            <Link
              className="lnk"
              to="/c/$company/projects/$project"
              params={{ company, project: project!.id }}
            >
              {project!.definition.name}
            </Link>
          )}
        </Fact>
      )}
      {!!called?.used && (
        <Fact name={t('goal_called')}>
          {t('caps_used', { n: called.used })}
          {called.counted > 0 && ` · ${t('caps_tokens', { n: short(called.tokens) })}`}
          <i>{t(team ? 'goal_called_team' : 'goal_called_all', { day: longDay(d.start) })}</i>
        </Fact>
      )}
      {up && (
        <Fact name={t('goal_serves')}>
          <GoalLink id={up.id}>{up.definition.text}</GoalLink>
        </Fact>
      )}
      {under.length > 0 && (
        <Fact name={t('goal_rests_on')}>
          {under.map((o) => (
            <span key={o.id} className="gl-u">
              <GoalLink id={o.id}>{o.definition.text}</GoalLink>
            </span>
          ))}
        </Fact>
      )}
      {children}
    </dl>
  );
}
