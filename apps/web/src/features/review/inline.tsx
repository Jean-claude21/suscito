import { Empty, Loading, Problem } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useReview } from '../../shared/api.ts';
import { Days, Read } from './review.tsx';

/** How an agent did, on a page: the few figures, then the days, what it was doing, and what failed. */
export function ReviewOf({ agent, days: first = 30 }: { agent: string; days?: number }) {
  const [days, setDays] = useState(first);
  const { data, error, refetch } = useReview(days, agent);
  return (
    <div className="rv">
      <Days value={days} onChange={setDays} />
      {error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading />
      ) : data[0] ? (
        <Read review={data[0]} />
      ) : (
        <Empty>{t('review_none')}</Empty>
      )}
    </div>
  );
}
