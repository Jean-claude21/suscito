// What a change of a skill would have given on works of before, beside what people kept of them.
import type { Field, Value } from '@kete/base';
import { Icon, type IconName } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { t } from '../../i18n/index.ts';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { Bits } from '../../shared/bits.tsx';
import { sentences } from '../../shared/sentences.ts';
import { Shown } from '../base/index.ts';
import { linesMoved } from './lines.ts';
import type { CorrectionJ, TriedJ } from './api.ts';

type One = TriedJ['compared'][number];

/** A value of a record, or of a request, read as its field says. */
function Said({
  of,
  value,
}: {
  of: { model: string | null; key: string; field?: unknown };
  value: unknown;
}) {
  const { data: models = [] } = useModels();
  const field = (of.field as Field | null | undefined) ?? fieldOf(models, of);
  if (value === null || value === undefined) return <span className="tx">{t('not_filled')}</span>;
  if (field) return <Shown field={field as Field} value={value as Value} brief />;
  return <>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</>;
}
const fieldOf = (models: ModelJ[], of: { model: string | null; key: string }) =>
  models.find((m) => m.id === of.model)?.fields.find((f) => f.key === of.key) as Field | undefined;
const long = (...all: unknown[]) =>
  all.every((v) => typeof v === 'string') && all.some((v) => (v as string).length > 60);

/** What a person changed of what the agent had written. */
export function Corrected({ all, closed }: { all: CorrectionJ[]; closed: number }) {
  const { data: models = [] } = useModels();
  return (
    <>
      <dl className="vals">
        {all.map((c) => (
          <div key={c.id}>
            <dt>{c.key ? c.label : t(c.said ? 'correction_said' : 'the_record')}</dt>
            <dd>
              {c.said ? (
                <span className="asis">{c.said}</span>
              ) : !c.key ? (
                t('you_removed')
              ) : Array.isArray(c.was) && fieldOf(models, c)?.kind === 'lines' ? (
                <Bits bits={linesMoved(fieldOf(models, c)!, c.was, c.now)} />
              ) : long(c.was, c.now) ? (
                <Bits bits={sentences(c.was as string, c.now as string)} />
              ) : (
                <>
                  <del>
                    <Said of={c} value={c.was} />
                  </del>
                  <Icon name="arrow" size={13} />
                  <Said of={c} value={c.now} />
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {closed > 0 && <p className="tx">{t('corrections_closed', { n: closed })}</p>}
    </>
  );
}

const LOOK: Record<One['verdict'], IconName> = {
  right: 'check',
  same: 'check',
  still: 'alert',
  lost: 'alert',
  read: 'eye',
};

export function TriedOn({ all }: { all: TriedJ[] }) {
  const { id: company } = useCompany();
  const each = all.flatMap((x) => x.compared);
  const n = (v: One['verdict']) => each.filter((c) => c.verdict === v).length;
  const working = all.some((x) => x.state === 'working');
  const of = n('right') + n('still');
  return (
    <section className="sk-tried" aria-label={t('tried_on')}>
      <h3>{t('tried_on')}</h3>
      <p role="status">
        {working
          ? t('trying_on', { n: all.filter((x) => x.state !== 'working').length, of: all.length })
          : [
              of > 0 && t('tried_right', { n: n('right'), of }),
              n('lost') > 0 ? t('tried_lost', { n: n('lost') }) : n('same') > 0 && t('tried_kept'),
              n('read') > 0 && t('tried_read', { n: n('read') }),
              !each.length && t('tried_nothing'),
            ]
              .filter(Boolean)
              .join(' ')}
      </p>
      <ul>
        {all.map((x) => (
          <li key={x.id}>
            <p>
              {x.title === null ? (
                <span className="tx">{t('case_closed_to_you')}</span>
              ) : (
                <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: x.id }}>
                  {x.title}
                </Link>
              )}
              {x.state !== 'done' && (
                <span className="ft">
                  {t(x.state === 'working' ? 'tried_working' : 'trial_stopped')}
                </span>
              )}
            </p>
            {x.compared.map((c, i) => (
              <div key={i} className={`vd v-${c.verdict}`}>
                <Icon name={LOOK[c.verdict]} size={14} />
                <div>
                  <b>{c.label}</b> <span>{t(`verdict_${c.verdict}`)}</span>
                  {c.verdict === 'read' && long(c.kept, c.now) ? (
                    <Bits bits={sentences(String(c.kept ?? ''), String(c.now ?? ''))} />
                  ) : c.verdict === 'right' || c.verdict === 'same' ? (
                    <p>
                      <Said of={c} value={c.now} />
                    </p>
                  ) : (
                    <p>
                      <Said of={c} value={c.now} /> {t('instead_of_kept')}{' '}
                      <Said of={c} value={c.kept} />
                    </p>
                  )}
                </div>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
