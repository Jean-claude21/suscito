// One bet. Three questions, never answered one with another: is it done, did it do anything, is the goal reached.
import { Button, Field, Icon, Loading, longDay, PageHead } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError, call, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import { Face, useTeam } from '../../shared/team.tsx';
import { RecordLink } from '../base/index.ts';
import { BetForm } from './bet-form.tsx';
import { BetTag } from './bets.tsx';
import { type BetJ, criterion, DECISION, isDue, useBets } from './bets-data.ts';
import { Closing } from './closing.tsx';
import { FiguresDialog } from './figures.tsx';
import { type GoalJ, useGoalDo, useGoals, whole } from './data.ts';
import { GoalLink, Reach } from './kit.tsx';

export const BackToBets = ({ goal }: { goal?: string | null | undefined }) => {
  const { id: company } = useCompany();
  const name = t(goal ? 'back_to_goal' : 'back_to_bets');
  const icon = <Icon name="left" />;
  return goal ? (
    <Link
      className="ib"
      to="/c/$company/objectives/$goal"
      params={{ company, goal }}
      aria-label={name}
      title={name}
    >
      {icon}
    </Link>
  ) : (
    <Link
      className="ib"
      to="/c/$company/objectives/bets"
      params={{ company }}
      aria-label={name}
      title={name}
    >
      {icon}
    </Link>
  );
};

export function BetPage() {
  const { bet: id } = useParams({ strict: false }) as { bet: string };
  const { show } = useSearch({ strict: false }) as { show?: 'edit' };
  const { loaded } = useTeam();
  const { data, error } = useBets();
  const goals = useGoals();
  if (!error && !goals.error && (!data || !loaded || !goals.data)) return <Loading />;
  const bet = data?.bets.find((b) => b.id === id);
  if (!bet || !goals.data)
    return (
      <>
        <PageHead title={t('bets')} back={<BackToBets />} />
        <div className="empty" role="alert">
          <p>
            {t(error instanceof ApiError && !error.status ? 'error_offline' : 'error_bet_unknown')}
          </p>
        </div>
      </>
    );
  const goal = goals.data.goals.find((g) => g.id === bet.goal);
  if (show && bet.may && bet.state === 'asked') return <BetForm key={id} was={bet} />;
  return <One key={id} bet={bet} goal={goal} all={data!.bets} today={data!.today} />;
}

function One({
  bet: b,
  goal,
  all,
  today,
}: {
  bet: BetJ;
  goal: GoalJ | undefined;
  all: BetJ[];
  today: string;
}) {
  const [early, setEarly] = useState(false);
  const [writing, write] = useState(false);
  const { me } = useCompany();
  const { definition: d, state, hands } = b;
  const due = isDue(b, today);
  const closing = b.may && state === 'running' && (due || early);
  const mayWrite = state === 'running' && (b.may || d.who.id === me.id) && (!!d.did || !d.count);
  return (
    <>
      <PageHead title={d.text} back={<BackToBets goal={b.goal} />}>
        {b.may && state === 'running' && !closing && (
          <Button icon="flag" onClick={() => setEarly(true)}>
            {t('bet_judge_now')}
          </Button>
        )}
      </PageHead>
      <div className="sc">
        <div className="tm gl-p">
          <div className="tm-main bt-main">
            <p>
              <BetTag of={b} today={today} />
            </p>
            {state === 'asked' && <Asked bet={b} />}
            <div className="bt-3">
              <section>
                <h2>{t('bet_is_done')}</h2>
                {state === 'asked' ? (
                  <p className="tx">{t('goal_not_begun')}</p>
                ) : d.did ? (
                  <p>
                    <b className="num">
                      {t('bet_times', { n: hands.did ?? 0, all: d.did.target })}
                    </b>{' '}
                    {d.did.text}
                  </p>
                ) : (
                  <p>{d.act}</p>
                )}
                {mayWrite && d.did && (
                  <button type="button" className="lnk" onClick={() => write(true)}>
                    {t('bet_write_figures')}
                  </button>
                )}
              </section>
              <section>
                <h2>{t('bet_has_effect')}</h2>
                <p>{d.what}</p>
                <Effect of={b} />
                <p className="tx">
                  {t('bet_line_is', { n: whole(d.need, d.unit) })}
                  {state === 'running' && b.judged.few && ` ${t('bet_few')}`}
                  {b.lost && ` ${t('goal_lost')}`}
                </p>
                {mayWrite && !d.count && (
                  <button type="button" className="lnk" onClick={() => write(true)}>
                    {t('bet_write_figures')}
                  </button>
                )}
              </section>
              <section>
                <h2>{t('bet_goal_reached')}</h2>
                <p>{goal ? <GoalLink id={goal.id}>{b.goalText}</GoalLink> : b.goalText}</p>
                {b.closed ? (
                  <p className="tx">
                    {t('bet_goal_then', {
                      n: whole(b.closed.goal.now, b.closed.goal.unit),
                      target: whole(b.closed.goal.target, b.closed.goal.unit),
                    })}
                  </p>
                ) : (
                  goal && <Reach of={goal} />
                )}
              </section>
            </div>
            {closing && (
              <Closing
                bet={b}
                goal={goal}
                today={today}
                onClose={due ? undefined : () => setEarly(false)}
              />
            )}
            {b.closed && <Ended bet={b} />}
          </div>
          <Beside of={b} goal={goal} all={all} />
        </div>
      </div>
      {writing && <FiguresDialog bet={b} onClose={() => write(false)} />}
    </>
  );
}

/** What it was before, what it is since: the same measure on the same line. */
function Effect({ of: { definition: d, before, since, state } }: { of: BetJ }) {
  const most =
    d.unit === '%' ? 100 : Math.max(d.need, before?.value ?? 0, since?.value ?? 0, 1) * 1.1;
  const at = (n: number) => `${Math.min(Math.max((n / most) * 100, 0), 100)}%`;
  const rows = [
    [t('bet_before'), before],
    ...(state === 'asked' ? [] : [[t('bet_since'), since] as const]),
  ] as const;
  return (
    <div className="bt-bars">
      {rows.map(([name, read]) => (
        <div key={name}>
          <span>{name}</span>
          <div className="gl-t" aria-hidden="true">
            {!!read?.value && <i style={{ width: at(read.value) }} />}
            <em style={{ left: at(d.need) }} />
          </div>
          <span className="num">
            {read?.value == null ? (
              t('bet_nothing_yet')
            ) : (
              <>
                <b>{whole(read.value, d.unit)}</b> <i>{t('bet_cases', { n: read.cases })}</i>
              </>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Nothing begins before someone says yes. */
function Asked({ bet: b }: { bet: BetJ }) {
  const { id: company } = useCompany();
  const { nameOf } = useTeam();
  const go = useNavigate();
  const [refusing, refuse] = useState(false);
  const begin = useGoalDo<void>((path) => call('POST', `${path}/bets/${b.id}/begin`, {}), false);
  return (
    <section className="bt-ask">
      <h2>
        {b.seen.length
          ? t('bet_seen_by', { name: nameOf(b.by) })
          : t('bet_proposes', { name: nameOf(b.by) })}
      </h2>
      {b.seen.length > 0 && (
        <ul>
          {b.seen.map((s, i) => (
            <li key={i}>
              <Icon name="cited" size={15} />
              <span>
                {s.text} {s.record && <RecordLink id={s.record} />}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p>{b.definition.act}</p>
      {b.may ? (
        <>
          <div className="row">
            <Button kind="pri" busy={begin.isPending} onClick={() => begin.mutate()}>
              {t('bet_begin')}
            </Button>
            <Button
              icon="pen"
              onClick={() =>
                void go({
                  to: '/c/$company/objectives/bets/$bet',
                  params: { company, bet: b.id },
                  search: { show: 'edit' },
                })
              }
            >
              {t('bet_correct')}
            </Button>
            <Button kind="gh" onClick={() => refuse(true)}>
              {t('refuse')}
            </Button>
          </div>
          <p className="tx">{t('bet_begin_tip')}</p>
        </>
      ) : (
        <p className="tx">{t('bet_waits')}</p>
      )}
      {refusing && <Refuse bet={b} onClose={() => refuse(false)} />}
    </section>
  );
}

function Refuse({ bet: b, onClose }: { bet: BetJ; onClose(): void }) {
  const { id: company } = useCompany();
  const { nameOf } = useTeam();
  const go = useNavigate();
  const [why, setWhy] = useState('');

  const refuse = useGoalDo<void>((path) => call('POST', `${path}/bets/${b.id}/refuse`, { why }));
  return (
    <Editing
      may
      title={t('bet_refuse')}
      action={t('refuse')}
      ready={!!why.trim()}
      onClose={onClose}
      onSave={() =>
        refuse
          .mutateAsync()
          .then(() => go({ to: '/c/$company/objectives/bets', params: { company } }))
      }
    >
      <Field
        label={t('goal_why')}
        {...(b.by.kind === 'agent' && { help: t('bet_refuse_tip', { name: nameOf(b.by) }) })}
      >
        <textarea
          className="inp"
          rows={2}
          maxLength={300}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
      </Field>
    </Editing>
  );
}

function Ended({ bet: b }: { bet: BetJ }) {
  const { who } = useTeam();
  const { decision, lesson, on, by, goal } = b.closed!;
  return (
    <section className="bt-end">
      <h2>{t('bet_ended_on', { day: longDay(on) })}</h2>
      <p className="bt-les">{lesson}</p>
      <p className="tx">
        {t('bet_decided', {
          what: t(DECISION[decision]),
          name: who(by)?.name ?? t('someone_gone'),
        })}
        {goal.broken && ` ${t('bet_limit_was')}`}
      </p>
    </section>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="gl-f">
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
const Someone = ({ id }: { id: string }) => {
  const { who } = useTeam();
  const one = who(id);
  return (
    <span className="gl-o">
      <Face who={one} size={24} />
      {one?.name ?? t('someone_gone')}
    </span>
  );
};
function Beside({ of: b, goal, all }: { of: BetJ; goal: GoalJ | undefined; all: BetJ[] }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const { definition: d, put } = b;
  const guard = goal?.definition.guard;
  const linked = [
    [t('bet_after'), all.find((o) => o.id === b.follows)],
    [t('bet_then'), all.find((o) => o.follows === b.id)],
  ] as const;
  const doer = who(d.who.id);
  return (
    <dl className="tm-side gl-side">
      <Fact name={t('bet_act')}>{d.act}</Fact>
      <Fact name={t('bet_who')}>
        <span className="bt-who">
          <Someone id={d.who.id} />
          {b.state === 'running' && doer?.kind === 'agent' && (
            <Link
              className="lnk"
              to="/c/$company/agents/$agent"
              params={{ company, agent: doer.id }}
            >
              {t('bet_write_to', { name: doer.name })}
            </Link>
          )}
        </span>
      </Fact>
      <Fact name={t('bet_criterion')}>
        {criterion(d as never)}
        {b.started && (
          <i>
            <Icon name="lock" size={12} /> {t('bet_locked', { day: longDay(b.started) })}
          </i>
        )}
      </Fact>
      <Fact name={t('bet_review')}>
        {longDay(d.review)}
        {put.map((p) => (
          <i key={p.on + p.to}>{t('bet_put_off', { day: longDay(p.from), why: p.why })}</i>
        ))}
      </Fact>
      {guard && !b.closed && (
        <Fact name={t('goal_guard')}>
          {guard.text}
          {goal.guard!.now !== null && (
            <i>{t('goal_now', { n: whole(goal.guard!.now, guard.unit) })}</i>
          )}
          {goal.guard!.broken && (
            <span className="gl-s gl-wait">
              <Icon name="alert" size={14} />
              {t('goal_broken')}
            </span>
          )}
        </Fact>
      )}
      <Fact name={t('bet_from_whom')}>
        <Someone id={b.by.id} />
      </Fact>
      {linked.map(
        ([name, other]) =>
          other && (
            <Fact key={name} name={name}>
              <Link
                className="lnk"
                to="/c/$company/objectives/bets/$bet"
                params={{ company, bet: other.id }}
              >
                {other.definition.text}
              </Link>
            </Fact>
          ),
      )}
    </dl>
  );
}
