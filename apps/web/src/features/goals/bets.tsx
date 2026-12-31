// What is tried for the goals, and what waits for someone.
import { Button, Icon, Loading, longDay, Part, Problem } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { type BetJ, betState, betsWaiting, isDue, useBets } from './bets-data.ts';
import { useGoals } from './data.ts';
import { GoalsHead } from './tabs.tsx';

export function BetTag({ of, today }: { of: BetJ; today: string }) {
  const { word, icon, tone } = betState(of, today);
  return (
    <span className={`gl-s ${tone && `gl-${tone}`}`}>
      <Icon name={icon} size={14} />
      {word}
    </span>
  );
}

/** Bets, each on its line: what it is for, or where it is when that is known already. */
export function BetList({ of, today, full }: { of: BetJ[]; today: string; full?: boolean }) {
  const { id: company } = useCompany();
  const { who, nameOf } = useTeam();
  return (
    <ul className="gl-l">
      {of.map((b) => (
        <li key={b.id}>
          <Link
            className="bt-row"
            to="/c/$company/objectives/bets/$bet"
            params={{ company, bet: b.id }}
          >
            <Face who={who(b.by.id)} size={26} />
            <span className="gl-n">
              <b>{b.definition.text}</b>
              <i>
                {full
                  ? t('bet_for', { goal: b.goalText })
                  : b.closed
                    ? b.closed.lesson
                    : b.state === 'asked'
                      ? t('bet_by', { name: nameOf(b.by) })
                      : t('bet_judged_on', { day: longDay(b.definition.review) })}
              </i>
            </span>
            <BetTag of={b} today={today} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function NewBet({ goal, quiet }: { goal?: string; quiet?: boolean }) {
  const { id: company } = useCompany();
  return (
    <Link
      className={quiet ? 'btn' : 'btn pri'}
      to="/c/$company/objectives/bets/new"
      params={{ company }}
      search={{ ...(goal && { goal }) }}
    >
      <Icon name="plus" size={15} />
      <span>{t('new_bet')}</span>
    </Link>
  );
}

export function Bets() {
  const { mayWork } = useCompany();
  const { loaded } = useTeam();
  const { data, error, refetch } = useBets();
  const goals = useGoals().data?.goals.filter((g) => !g.paused);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data || !loaded || !goals) return <Loading />;
  const { bets, today } = data;
  const running = bets.filter((b) => b.state === 'running');
  const sets = [
    [t('bets_asked'), bets.filter((b) => b.state === 'asked')],
    [t('bets_due'), running.filter((b) => isDue(b, today))],
    [t('goals_now'), running.filter((b) => !isDue(b, today))],
    [t('bets_ended'), bets.filter((b) => b.state === 'done')],
  ] as const;
  const make = mayWork && goals.length > 0 && <NewBet />;
  return (
    <>
      <GoalsHead tab="bets">{bets.length > 0 && make}</GoalsHead>
      <div className="sc">
        {bets.length ? (
          <div className="col w gl">
            <p className="lead">{t('bets_lead')}</p>
            {sets.map(
              ([name, of]) =>
                of.length > 0 && (
                  <section key={name}>
                    <h2>{name}</h2>
                    <BetList full of={of} today={today} />
                  </section>
                ),
            )}
          </div>
        ) : (
          <div className="empty big">
            <h2>{t('no_bets')}</h2>
            <p>{t(goals.length ? 'bets_lead' : 'no_bets_no_goal')}</p>
            {make}
          </div>
        )}
      </div>
    </>
  );
}

/** Each that waits for a decision, with what to do of it. */
export function BetsToDecide({ of }: { of: BetJ[] }) {
  const { id: company } = useCompany();
  const { who, nameOf } = useTeam();
  const go = useNavigate();
  return (
    <ul className="ck gl-d">
      {of.map((b) => (
        <li key={b.id}>
          <Face who={who(b.by.id)} size={32} />
          <span>
            <b>
              {b.state === 'asked' ? t('bet_proposes', { name: nameOf(b.by) }) : t('bet_to_judge')}
            </b>
            <i>{b.definition.text}</i>
          </span>
          <Button
            onClick={() =>
              void go({
                to: '/c/$company/objectives/bets/$bet',
                params: { company, bet: b.id },
              })
            }
          >
            {t(b.state === 'asked' ? 'bet_reread' : 'bet_judge')}
          </Button>
        </li>
      ))}
    </ul>
  );
}
export const useBetsWaiting = () => betsWaiting(useBets().data);

/** What is tried for one goal, and a way to try something else. */
export function BetsFor({ goal, open }: { goal: string; open: boolean }) {
  const { mayWork } = useCompany();
  const { data } = useBets();
  const of = data?.bets.filter((b) => b.goal === goal) ?? [];
  const make = mayWork && open;
  if (!data || (!of.length && !make)) return null;
  return (
    <Part level="h2" title={t('bets')}>
      {of.length > 0 ? (
        <BetList of={of} today={data.today} />
      ) : (
        <p className="tx">{t('no_bets_here')}</p>
      )}
      {make && (
        <div className="bt-add">
          <NewBet quiet goal={goal} />
        </div>
      )}
    </Part>
  );
}

/** Those an agent takes part in, and what they taught. */
export function BetsOf({ id, page }: { id: string; page?: boolean }) {
  const { data } = useBets();
  const of = data?.bets.filter((b) => b.by.id === id || b.definition.who.id === id) ?? [];
  if (!of.length) return null;
  return (
    <Part level={page ? 'h2' : 'h3'} title={t('bets_and_lessons')}>
      <BetList of={of} today={data!.today} />
    </Part>
  );
}
