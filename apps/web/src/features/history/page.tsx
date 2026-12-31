import { Button, dayName, Loading, PageHead, Problem } from '@kete/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { type Kind, KINDS, type PastJ, usePast } from './data.ts';
import { PastLine } from './lines.tsx';

/** What happened in the company, the latest first. */
export function HistoryPage() {
  const { id: company, mayManage } = useCompany();
  const { kind = 'all' } = useSearch({ strict: false }) as { kind?: Kind };
  const { agents } = useTeam();
  const go = useNavigate();
  const list = usePast(kind);
  const days = new Map<string, PastJ[]>();
  for (const line of list.data?.pages.flatMap((p) => p.lines) ?? []) {
    const day = dayName(line.mark.at);
    days.set(day, [...(days.get(day) ?? []), line]);
  }
  return (
    <>
      <PageHead title={t('nav_history')}>
        {mayManage && agents.length > 0 && (
          <Link className="btn" to="/c/$company/history/back" params={{ company }}>
            {t('back_on_agent')}
          </Link>
        )}
      </PageHead>
      <div className="sc">
        <div className="col w past">
          <div className="picks" role="group" aria-label={t('nav_history')}>
            {KINDS.filter((k) => k !== 'settings' || mayManage).map((k) => (
              <button
                key={k}
                type="button"
                className={k === kind ? 'on' : ''}
                aria-pressed={k === kind}
                onClick={() =>
                  void go({
                    to: '/c/$company/history',
                    params: { company },
                    search: k === 'all' ? {} : { kind: k },
                    replace: true,
                  })
                }
              >
                {t(`past_${k}`)}
              </button>
            ))}
          </div>
          {list.error ? (
            <Problem error={list.error} retry={() => void list.refetch()} />
          ) : !list.data ? (
            <Loading />
          ) : (
            <>
              {[...days].map(([day, lines]) => (
                <section key={day}>
                  <h2>{day}</h2>
                  <ul>
                    {lines.map((l) => (
                      <PastLine key={l.mark.id} line={l} />
                    ))}
                  </ul>
                </section>
              ))}
              {!days.size && !list.hasNextPage && <p className="tx">{t('past_none')}</p>}
              {list.hasNextPage && (
                <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {t('older')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
