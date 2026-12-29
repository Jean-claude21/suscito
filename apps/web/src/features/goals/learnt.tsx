// What the bets showed, what did not work included.
import { Loading, longDay, Problem } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { BetTag } from './bets.tsx';
import { type BetJ, useBets } from './bets-data.ts';
import { whole } from './data.ts';
import { GoalsHead } from './tabs.tsx';

const against = ({ before, closed, definition: { unit } }: BetJ) =>
  closed!.since.value === null
    ? ''
    : before?.value == null
      ? whole(closed!.since.value, unit)
      : t('review_against', {
          n: whole(closed!.since.value, unit),
          was: whole(before.value, unit),
        });

export function Learnt() {
  const { id: company } = useCompany();
  const { data, error, refetch } = useBets();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const ended = data.bets
    .filter((b) => b.closed)
    .sort((a, b) => b.closed!.on.localeCompare(a.closed!.on));
  return (
    <>
      <GoalsHead tab="learnt" />
      <div className="sc">
        {ended.length ? (
          <div className="col w gl">
            <p className="lead">{t('learnt_lead')}</p>
            <ul className="gl-l">
              {ended.map((b) => (
                <li key={b.id}>
                  <Link
                    className="bt-row bt-learnt"
                    to="/c/$company/objectives/bets/$bet"
                    params={{ company, bet: b.id }}
                  >
                    <span className="gl-n">
                      <b>{b.closed!.lesson}</b>
                      <i>
                        {[
                          b.definition.text.replace(/\.$/, ''),
                          against(b),
                          t('bet_ended_on', { day: longDay(b.closed!.on) }),
                        ]
                          .filter(Boolean)
                          .join('. ')}
                      </i>
                    </span>
                    <BetTag of={b} today={data.today} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="empty big">
            <h2>{t('no_lesson_yet')}</h2>
            <p>{t('no_lesson_yet_tip')}</p>
          </div>
        )}
      </div>
    </>
  );
}
