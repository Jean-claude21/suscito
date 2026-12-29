import type { Count } from '@kete/goals';
import { errorText, Icon } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { call, type EntryJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { counts } from './count-fields.tsx';
import { whole } from './data.ts';

interface Trial {
  value: number | null;
  kept: number;
  of: number;
  apart: number;
  first: EntryJ[];
  more: boolean;
}
/** What this count gives now, once one has stopped writing. */
export function useTrial(count: Count | null, start: string) {
  const { id, path } = useCompany();
  const now = JSON.stringify({ count, start });
  const [asked, ask] = useState(now);
  useEffect(() => {
    const wait = setTimeout(() => ask(now), 250);
    return () => clearTimeout(wait);
  }, [now]);
  return useQuery({
    queryKey: [id, 'goals', 'try', asked],
    queryFn: () => call<Trial>('POST', `${path}/goals/try`, JSON.parse(asked)),
    enabled:
      !!count && counts(count) && !!start && asked !== JSON.stringify({ count: null, start }),
    placeholderData: keepPreviousData,
  });
}

/** Beside what is written: what the records say of it already. */
export function Preview({
  count,
  trial: { data, error },
  unit,
}: {
  count: Count | null;
  trial: ReturnType<typeof useTrial>;
  unit: string;
}) {
  const { data: models = [] } = useModels();
  const table = models.find((m) => m.id === count?.model)?.name;
  return (
    <aside className="gl-pre" aria-live="polite">
      <h3>{t('goal_what_counts')}</h3>
      {!count ? (
        <p>
          <Icon name="pen" size={15} /> {t('goal_hand_tip')}
        </p>
      ) : !counts(count) ? (
        <p>{t(count.of === 'share' ? 'goal_say_good' : 'goal_say_field')}</p>
      ) : error ? (
        <p>{errorText(error)}</p>
      ) : data && table ? (
        <>
          <p>
            <Icon name="table" size={15} />{' '}
            {t(count.of === 'share' ? 'goal_counted_share' : 'goal_counted', {
              n: data.kept,
              all: data.of,
              table,
            })}{' '}
            {data.value === null ? (
              t('goal_no_figure')
            ) : (
              <>
                {t('aim_now')} : <b className="num">{whole(data.value, unit)}</b>
              </>
            )}
          </p>
          {data.apart > 0 && <p className="tx">{t('goal_apart', { n: data.apart })}</p>}
          {data.first.length > 0 && (
            <ul className="tx">
              {data.first.map((r) => (
                <li key={r.id}>{r.title}</li>
              ))}
              {data.kept > data.first.length && <li>…</li>}
            </ul>
          )}
        </>
      ) : null}
    </aside>
  );
}
