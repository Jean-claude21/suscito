import { Chart, saySpan } from '@kete/displays';
import { Dialog, Empty, lasted, Loading, Part, Problem, Seg, when } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { has, t } from '../../i18n/index.ts';
import { type ReviewJ, useCompany, useReview } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { short, success } from './read.ts';

const PERIODS = [7, 30, 90];
export const Days = ({ value, onChange }: { value: number; onChange(days: number): void }) => (
  <Seg
    name={t('period')}
    value={`${value}` as `${number}`}
    onChange={(v) => onChange(Number(v))}
    options={PERIODS.map((n): [`${number}`, string] => [`${n}`, t('last_days', { n })])}
  />
);

/** How an agent did: the few figures, then the days, what it was doing, and what failed. */
export function ReviewDialog({
  agent,
  days: first,
  onClose,
}: {
  agent: { id: string; name: string };
  days: number;
  onClose(): void;
}) {
  const [days, setDays] = useState(first);
  const { data, error, refetch } = useReview(days, agent.id);
  return (
    <Dialog wide title={t('review_of', { name: agent.name })} onClose={onClose}>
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
    </Dialog>
  );
}

export function Read({ review: r }: { review: ReviewJ }) {
  const { id: company } = useCompany();
  const { work } = useTeam();
  const decided = r.accepted + r.refused;
  const figures: [string, string, (string | undefined)?][] = [
    [t('passes'), short(r.passes)],
    [t('passes_ended'), success(r)],
    [t('usual_time'), r.median === null ? '–' : lasted(r.median)],
    ...(decided
      ? [[t('proposals'), t('proposals_of', { n: r.accepted, all: decided })] as [string, string]]
      : []),
    r.counted
      ? [
          t('tokens'),
          short(r.tokens),
          r.counted < r.passes ? t('tokens_part', { n: r.counted, all: r.passes }) : undefined,
        ]
      : [t('tokens'), t('tokens_unknown'), t('tokens_unknown_tip')],
  ];
  const failed = r.failed > 0;
  const name = (id: string | null) =>
    id === null
      ? t('in_talks')
      : (work?.attributions.find((a) => a.id === id)?.definition.name ?? t('attribution_gone'));
  return (
    <>
      <dl className="rv-figures">
        {figures.map(([title, value, note]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
            {note && <dd className="tx">{note}</dd>}
          </div>
        ))}
      </dl>
      <Part title={t('day_by_day')}>
        <Chart
          name={t('day_by_day')}
          along
          line={false}
          height={180}
          measure={{ of: 'count' }}
          series={[
            { key: 'done', label: t('passes_ended'), colour: 0 },
            ...(failed ? [{ key: 'failed', label: t('passes_failed'), colour: 1 }] : []),
          ]}
          bars={r.days.map((d) => ({
            key: d.day,
            label: saySpan(d.day, 'day', true),
            parts: failed ? [d.done, d.failed] : [d.done],
          }))}
        />
      </Part>
      {r.parts.length > 1 && (
        <Part title={t('by_attribution')}>
          <div className="tw" tabIndex={0} role="region" aria-label={t('by_attribution')}>
            <table className="rv-table">
              <thead>
                <tr>
                  <th>{t('attribution')}</th>
                  <th>{t('passes')}</th>
                  <th>{t('passes_ended')}</th>
                  <th>{t('usual_time')}</th>
                </tr>
              </thead>
              <tbody>
                {r.parts.map((p) => (
                  <tr key={p.attribution}>
                    <td>{name(p.attribution)}</td>
                    <td>{short(p.passes)}</td>
                    <td>{success(p)}</td>
                    <td>{p.median === null ? '–' : lasted(p.median)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Part>
      )}
      {r.failures.length > 0 && (
        <Part title={t('last_failures')}>
          <div className="lines">
            {r.failures.map((f, i) => {
              const key = `problem_${f.problem}`;
              const inside = (
                <span>
                  <b>{t(has(key) ? key : 'problem_agent_error')}</b>
                  <i>{[when(f.at), f.title].filter(Boolean).join(' · ')}</i>
                </span>
              );
              return f.case ? (
                <Link
                  key={i}
                  className="line"
                  to="/c/$company/cases/$case"
                  params={{ company, case: f.case }}
                >
                  {inside}
                </Link>
              ) : (
                <div key={i} className="line">
                  {inside}
                </div>
              );
            })}
          </div>
        </Part>
      )}
    </>
  );
}
