// What the company wants to reach, as far as whoever looks is concerned.
import { Button, Icon, Loading, Problem } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { AnswerBack } from './answers.tsx';
import {
  figure,
  type GoalJ,
  leadsTo,
  MOST,
  stateOf,
  useGoals,
  type Waiting,
  waiting,
} from './data.ts';
import { BetsToDecide, useBetsWaiting } from './bets.tsx';
import { GoalLink, GoalList } from './kit.tsx';
import { GoalsHead } from './tabs.tsx';

export function Goals() {
  const { id: company } = useCompany();
  const { teams, loaded } = useTeam();
  const places = useMyPlaces();
  const { data, error, refetch } = useGoals();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data || !loaded) return <Loading />;
  const { goals } = data;
  const on = goals.filter((g) => !g.paused);
  const off = goals.filter((g) => g.paused);
  const wait = waiting(goals);
  const groups = [
    {
      name: t('review_whole'),
      of: on.filter((g) => g.place.kind === 'company'),
      full: true,
    },
    ...teams.map((g) => ({
      name: g.definition.name,
      of: on.filter((o) => o.place.kind === 'team' && o.place.id === g.id),
      full: true,
    })),
    { name: t('projects'), of: on.filter((g) => g.place.kind === 'project'), full: false },
  ].filter((g) => g.of.length);
  const make = places.length > 0 && (
    <Link className="btn pri" to="/c/$company/objectives/new" params={{ company }}>
      <Icon name="plus" size={15} />
      <span>{t('new_goal')}</span>
    </Link>
  );
  return (
    <>
      <GoalsHead tab="now">{goals.length > 0 && make}</GoalsHead>
      <div className="sc">
        {goals.length ? (
          <div className="col w gl">
            {wait.length > 0 && (
              <section>
                <h2>{t('goals_look_first')}</h2>
                <WaitingList of={wait} />
              </section>
            )}
            {groups.map(({ name, of, full }) => (
              <section key={name}>
                <h2>
                  {name}
                  {full && of.length >= MOST && <span className="tx">{t('goals_full')}</span>}
                </h2>
                <GoalList of={of} />
              </section>
            ))}
            {off.length > 0 && (
              <section>
                <h2>{t('goals_paused')}</h2>
                <GoalList of={off} />
              </section>
            )}
            {on.length > 0 && (
              <p className="tx gl-k">
                <span className="gl-t" aria-hidden="true">
                  <i style={{ width: '45%' }} />
                  <em style={{ left: '62%' }} />
                </span>
                {t('goals_key')}
              </p>
            )}
          </div>
        ) : (
          <div className="empty big">
            <h2>{t('no_goals')}</h2>
            <p>{t(places.length ? 'no_goals_tip' : 'no_goals_yours')}</p>
            {make}
          </div>
        )}
      </div>
    </>
  );
}

/** Where they may set a goal: what they lead, or all of it for who manages. */
export function useMyPlaces() {
  const { id: company, me, mayManage, mayWork } = useCompany();
  const { teams, work } = useTeam();
  const leads = (lead: string | null) => mayManage || (mayWork && lead === me.id);
  return [
    ...teams.map(({ id, definition: d }) => ({ kind: 'team', id, name: d.name, lead: d.lead })),
    ...(work?.projects ?? [])
      .filter((p) => !p.definition.ended)
      .map(({ id, definition: d }) => ({ kind: 'project', id, name: d.name, lead: d.lead })),
    ...(mayManage
      ? [{ kind: 'company', id: company, name: t('review_whole'), lead: me.id as string | null }]
      : []),
  ].filter((p) => leads(p.lead));
}

const SAID = { if: 'goal_if', no: 'goal_no' } as const;
/** Each with who it comes from, and what to do of it. */
export function WaitingList({ of }: { of: Waiting[] }) {
  const { who } = useTeam();
  const { id: company } = useCompany();
  const go = useNavigate();
  const [answering, answer] = useState<GoalJ | null>(null);
  return (
    <>
      <ul className="ck gl-d">
        {of.map(({ goal: g, why }) => {
          const { word, icon, tone } = stateOf(g);
          const { last, definition: d } = g;
          const by = who(last?.who);
          return (
            <li key={g.id}>
              {why === 'said' ? (
                <Face who={by} size={32} />
              ) : (
                <span className={`gl-ic gl-${tone}`}>
                  <Icon name={icon} />
                </span>
              )}
              <span>
                {why === 'said' ? (
                  <>
                    <b>{t('goal_says', { name: by?.name ?? t('someone_gone'), goal: d.text })}</b>
                    <i>
                      {t(SAID[last!.how as 'if' | 'no'])}. {last!.text}
                    </i>
                  </>
                ) : (
                  <>
                    <b>{t('goal_state_of', { state: word, goal: d.text })}</b>
                    <i>
                      {g.standing.how === 'broken'
                        ? t('goal_limit_now', {
                            text: d.guard!.text,
                            n: figure(g.guard!.now, d.guard!.unit),
                          })
                        : leadsTo(g)}
                    </i>
                  </>
                )}
              </span>
              {why === 'said' ? (
                <Button onClick={() => answer(g)}>{t('answer')}</Button>
              ) : (
                <Button
                  onClick={() =>
                    void go({
                      to: '/c/$company/objectives/$goal',
                      params: { company, goal: g.id },
                    })
                  }
                >
                  {t('goal_look')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {answering && <AnswerBack goal={answering} onClose={() => answer(null)} />}
    </>
  );
}

/** For whoever does the work: what it is for, and what they can do. */
export function WhatFor() {
  const { me } = useCompany();
  const { teams, work, isIn } = useTeam();
  const { data } = useGoals();
  const mine = (data?.goals ?? []).filter(
    ({ place, paused, may }) =>
      !paused &&
      !may.change &&
      (place.kind === 'company' ||
        (place.kind === 'team'
          ? teams.some((g) => g.id === place.id && isIn(g, me.id))
          : work?.projects.some(
              (p) => p.id === place.id && p.definition.members.some((m) => m.id === me.id),
            ))),
  );
  if (!mine.length) return null;
  return (
    <>
      <h2>{t('what_work_is_for')}</h2>
      <div className="lines gl-me">
        {mine.map((g) => (
          <GoalLine key={g.id} of={g} />
        ))}
      </div>
    </>
  );
}

export function GoalLine({ of }: { of: GoalJ }) {
  const { lever, text } = of.definition;
  const { word, icon, tone } = stateOf(of);
  return (
    <GoalLink id={of.id} className="line">
      <Icon name="flag" />
      <span>
        <b>{text}</b>
        <i>{lever ? t('goal_you_can', { text: lever.text }) : leadsTo(of)}</i>
      </span>
      <em className={`gl-s ${tone && `gl-${tone}`}`}>
        <Icon name={icon} size={14} />
        {word}
      </em>
    </GoalLink>
  );
}

/** On the first page of the day: what waits for them, then what it is all for. */
export function TodayGoals() {
  const { data } = useGoals();
  const wait = waiting(data?.goals ?? []);
  const bets = useBetsWaiting();
  if (!wait.length && !bets.length) return null;
  return (
    <>
      <h2>{t('nav_goals')}</h2>
      {wait.length > 0 && <WaitingList of={wait} />}
      {bets.length > 0 && <BetsToDecide of={bets} />}
    </>
  );
}
