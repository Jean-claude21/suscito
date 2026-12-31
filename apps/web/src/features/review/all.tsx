import { Empty, lasted, Loading, Problem } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useReview } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { short, success } from './read.ts';
import { Days, ReviewDialog } from './review.tsx';

/** Every agent beside the others. */
export function ReviewAll() {
  const [days, setDays] = useState(30);
  const { data, error, refetch } = useReview(days);
  const { who } = useTeam();
  const [open, setOpen] = useState<string | null>(null);
  const name = (id: string) => who(id)?.name ?? t('someone_gone');
  return (
    <>
      <p className="lead">{t('review_all_tip')}</p>
      <Days value={days} onChange={setDays} />
      {error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading />
      ) : !data.length ? (
        <Empty>{t('review_none')}</Empty>
      ) : (
        <div className="tw" tabIndex={0} role="region" aria-label={t('review_all_tip')}>
          <table className="rv-table">
            <thead>
              <tr>
                <th>{t('agent')}</th>
                <th>{t('passes')}</th>
                <th>{t('passes_ended')}</th>
                <th>{t('usual_time')}</th>
                <th>{t('tokens')}</th>
              </tr>
            </thead>
            <tbody>
              {[...data]
                .sort((a, b) => b.passes - a.passes)
                .map((r) => (
                  <tr key={r.agent}>
                    <td>
                      <button type="button" className="lnk" onClick={() => setOpen(r.agent)}>
                        {name(r.agent)}
                      </button>
                    </td>
                    <td>{short(r.passes)}</td>
                    <td>{success(r)}</td>
                    <td>{r.median === null ? '–' : lasted(r.median)}</td>
                    <td>{r.counted ? short(r.tokens) : t('tokens_unknown')}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <ReviewDialog
          agent={{ id: open, name: name(open) }}
          days={days}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
