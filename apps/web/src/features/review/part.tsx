import { Icon, lasted, Part } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useReview } from '../../shared/api.ts';
import { short, success } from './read.ts';
import { ReviewDialog } from './review.tsx';

const DAYS = 30;

/** How an agent does, in a line. Nothing before it has worked. */
export function ReviewPart({ agent }: { agent: { id: string; name: string } }) {
  const { data } = useReview(DAYS, agent.id);
  const [open, setOpen] = useState(false);
  const r = data?.[0];
  if (!r?.passes) return null;
  return (
    <Part title={t('review')}>
      <button
        type="button"
        className="line"
        aria-label={t('review_open', { passes: r.passes, success: success(r) })}
        onClick={() => setOpen(true)}
      >
        <Icon name="chart" />
        <span className="rv-line">
          {[
            [short(r.passes), t('passes')],
            [success(r), t('passes_ended')],
            [r.median === null ? '–' : lasted(r.median), t('time_taken')],
          ].map(([value, name]) => (
            <span key={name}>
              <b>{value}</b>
              <i>{name}</i>
            </span>
          ))}
        </span>
      </button>
      {open && <ReviewDialog agent={agent} days={DAYS} onClose={() => setOpen(false)} />}
    </Part>
  );
}
