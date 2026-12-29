// Looking at it all together: what moved, what was learned, what is seen outside; then what one decides.
import {
  Button,
  Field,
  FormError,
  Icon,
  type IconName,
  Loading,
  longDay,
  Problem,
  tell,
} from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { call, useCompany } from '../../shared/api.ts';
import { type Key, t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import { Face, useTeam } from '../../shared/team.tsx';
import { RecordLink } from '../base/index.ts';
import { BetsToDecide } from './bets.tsx';
import {
  type BetJ,
  betsWaiting,
  type ReviewsJ,
  type SignJ,
  useBets,
  useReviews,
} from './bets-data.ts';
import { figure, type GoalJ, runs, useGoalDo, useGoals, waiting, whole } from './data.ts';
import { GoalLink, StateTag } from './kit.tsx';
import { useMyPlaces, WaitingList } from './list.tsx';
import { GoalsHead } from './tabs.tsx';

export function ReviewPage() {
  const { mayWork } = useCompany();
  const { loaded } = useTeam();
  const goals = useGoals();
  const bets = useBets();
  const { data, error, refetch } = useReviews();
  const [noting, note] = useState(false);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data || !loaded || !goals.data || !bets.data) return <Loading />;
  const on = goals.data.goals.filter((g) => !g.paused);
  const wait = betsWaiting(bets.data);
  const due = wait.filter((b) => b.state === 'running');
  const asked = wait.filter((b) => b.state === 'asked');
  const look = waiting(goals.data.goals);
  if (!goals.data.goals.length && !data.reviews.length)
    return (
      <>
        <GoalsHead tab="review" />
        <div className="sc">
          <div className="empty big">
            <h2>{t('no_review')}</h2>
            <p>{t('no_review_tip')}</p>
          </div>
        </div>
      </>
    );
  return (
    <>
      <GoalsHead tab="review">
        {mayWork && on.length > 0 && (
          <Button icon="plus" onClick={() => note(true)}>
            {t('sign_new')}
          </Button>
        )}
      </GoalsHead>
      <div className="sc">
        <div className="col w gl">
          <p className="lead">{t('review_lead')}</p>
          <Moved goals={on} data={data} />
          <section>
            <h2>{t('bets_due')}</h2>
            {due.length ? <BetsToDecide of={due} /> : <p className="tx">{t('review_no_due')}</p>}
          </section>
          <Outside signs={data.signs} goals={on} bets={bets.data.bets} />
          {(look.length > 0 || asked.length > 0) && (
            <section>
              <h2>{t('review_to_decide')}</h2>
              {look.length > 0 && <WaitingList of={look} />}
              {asked.length > 0 && <BetsToDecide of={asked} />}
            </section>
          )}
          <Finish />
          <Past of={data.reviews} />
        </div>
      </div>
      {noting && <Note goals={on} onClose={() => note(false)} />}
    </>
  );
}

/** What each did since the last time, up or down, whatever is wanted of it. */
function Moved({ goals, data: { was, since } }: { goals: GoalJ[]; data: ReviewsJ }) {
  const moved = goals.flatMap((g) => {
    const before = was[g.id] ?? g.definition.from;
    return !runs(g) || g.now === null || g.now === before
      ? []
      : [{ g, before, by: g.now - before }];
  });
  return (
    <section>
      <h2>
        {t('review_moved')}
        <span className="tx">{t('review_since', { day: longDay(since) })}</span>
      </h2>
      {moved.length ? (
        <ul className="gl-l">
          {moved.map(({ g, before, by }) => (
            <li key={g.id}>
              <GoalLink id={g.id} className="bt-row">
                <span className="bt-mv num">
                  {by > 0 ? '+' : '−'}
                  {figure(Math.abs(by), '')}
                </span>
                <span className="gl-n">
                  <b>{g.definition.text}</b>
                  <i>
                    {t('review_against', {
                      n: whole(g.now, g.definition.unit),
                      was: whole(before, g.definition.unit),
                    })}
                  </i>
                </span>
                <StateTag of={g} />
              </GoalLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tx">{t('review_nothing_moved')}</p>
      )}
    </section>
  );
}

const KIND: Record<SignJ['kind'], [Key, IconName]> = {
  lost: ['sign_lost', 'x'],
  asked: ['sign_asked', 'spark'],
  risk: ['sign_risk', 'alert'],
};
function Outside({ signs, goals, bets }: { signs: SignJ[]; goals: GoalJ[]; bets: BetJ[] }) {
  const { id: company, me, mayWork } = useCompany();
  const { nameOf } = useTeam();
  const drop = useGoalDo<string>((path, id) => call('DELETE', `${path}/signs/${id}`), false);
  // Once tried and concluded, it has served.
  const open = signs.filter((s) => !bets.some((b) => b.id === s.bet && b.closed));
  return (
    <section>
      <h2>{t('review_outside')}</h2>
      {open.length ? (
        <ul className="bt-out">
          {open.map((s) => {
            const [word, icon] = KIND[s.kind];
            const goal = goals.find((g) => g.id === s.goal);
            const may = mayWork && (s.by.id === me.id || !!goal?.may.write);
            return (
              <li key={s.id}>
                <span className="gl-ic">
                  <Icon name={icon} />
                </span>
                <span className="gl-n">
                  <b>
                    {t(word)} : {s.text}
                  </b>
                  <i>
                    {s.source}. {t('sign_by', { name: nameOf(s.by), day: longDay(s.day) })}
                  </i>
                  {s.record && <RecordLink id={s.record} />}
                </span>
                <span className="bt-do">
                  {s.bet && bets.some((b) => b.id === s.bet) ? (
                    <Link
                      className="lnk"
                      to="/c/$company/objectives/bets/$bet"
                      params={{ company, bet: s.bet }}
                    >
                      {t('sign_tried')}
                    </Link>
                  ) : (
                    mayWork &&
                    goal && (
                      <Link
                        className="btn"
                        to="/c/$company/objectives/bets/new"
                        params={{ company }}
                        search={{ sign: s.id }}
                      >
                        {t('sign_to_bet')}
                      </Link>
                    )
                  )}
                  {may && (
                    <button
                      type="button"
                      className="ib sm"
                      aria-label={t('sign_drop', { text: s.text })}
                      title={t('sign_drop', { text: s.text })}
                      disabled={drop.isPending}
                      onClick={() => drop.mutate(s.id)}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tx">{t('review_no_sign')}</p>
      )}
    </section>
  );
}

const KINDS = ['lost', 'asked', 'risk'] as const;
function Note({ goals, onClose }: { goals: GoalJ[]; onClose(): void }) {
  const [kind, setKind] = useState<SignJ['kind']>('lost');
  const [goal, setGoal] = useState(goals[0]!.id);
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const save = useGoalDo<Pick<SignJ, 'kind' | 'goal' | 'text' | 'source'>>((path, sign) =>
    call('POST', `${path}/signs`, sign),
  );
  return (
    <Editing
      may
      title={t('sign_new')}
      ready={!!text.trim() && !!source.trim()}
      onClose={onClose}
      onSave={() => save.mutateAsync({ kind, goal, text, source })}
    >
      <fieldset className="gl-rad bt-in">
        <legend>{t('sign_what')}</legend>
        {KINDS.map((k) => (
          <label key={k}>
            <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
            {t(KIND[k][0])}
          </label>
        ))}
      </fieldset>
      <Field label={t('sign_text')}>
        <input
          className="inp"
          maxLength={300}
          placeholder={t('sign_text_ex')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Field label={t('sign_source')} help={t('sign_source_tip')}>
        <input
          className="inp"
          maxLength={300}
          placeholder={t('sign_source_ex')}
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
      </Field>
      <Field label={t('sign_goal')}>
        <select className="inp" value={goal} onChange={(e) => setGoal(e.target.value)}>
          {goals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.definition.text}
            </option>
          ))}
        </select>
      </Field>
    </Editing>
  );
}

/** Written by who leads, for the place they lead. */
function Finish() {
  const { id: company, mayManage } = useCompany();
  const led = useMyPlaces();
  const places = [
    ...(mayManage ? [{ kind: 'company', id: company, name: t('review_whole') }] : []),
    ...led,
  ];
  const [at, setAt] = useState('');
  const [text, setText] = useState('');
  const place = places.find((p) => p.id === at) ?? places[0];
  const finish = useGoalDo<void>((path) =>
    call('POST', `${path}/reviews`, { place: { kind: place!.kind, id: place!.id }, text }),
  );
  if (!place) return null;
  return (
    <section>
      <h2>{t('review_decided')}</h2>
      <form
        className="bt-fin"
        onSubmit={(e) => {
          e.preventDefault();
          finish.mutate(undefined, {
            onSuccess: () => {
              setText('');
              tell(t('review_done'));
            },
          });
        }}
      >
        {places.length > 1 && (
          <Field label={t('review_for')}>
            <select className="inp" value={place.id} onChange={(e) => setAt(e.target.value)}>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <textarea
          className="inp"
          rows={3}
          maxLength={5000}
          aria-label={t('review_decided')}
          placeholder={t('review_text_ex')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <FormError error={finish.error} />
        <div className="row">
          <Button type="submit" kind="pri" disabled={!text.trim()} busy={finish.isPending}>
            {t('review_finish')}
          </Button>
          <span className="tx">
            {t(place.kind === 'company' ? 'review_told_all' : 'review_told')}
          </span>
        </div>
      </form>
    </section>
  );
}

function Past({ of }: { of: ReviewsJ['reviews'] }) {
  const { who, teams, work } = useTeam();
  const nameAt = ({ kind, id }: ReviewsJ['reviews'][number]['place']) =>
    kind === 'company'
      ? t('review_whole')
      : ((kind === 'team' ? teams : work!.projects).find((p) => p.id === id)?.definition.name ??
        '');
  if (!of.length) return null;
  return (
    <section>
      <h2>{t('review_past')}</h2>
      <ul className="gl-l">
        {of.map((r) => (
          <li key={r.id} className="bt-past">
            <Face who={who(r.by)} size={28} />
            <span>
              <b>
                {longDay(r.day)}, {nameAt(r.place)}
              </b>
              <p>{r.text}</p>
              <i>
                {t('review_figures', {
                  goals: r.figures.goals ?? 0,
                  begun: r.figures.begun ?? 0,
                  ended: r.figures.ended ?? 0,
                })}
              </i>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
