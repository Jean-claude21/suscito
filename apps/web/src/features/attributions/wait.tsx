// When a step really begins: only if a result says so, and not before its moment.
import { Field, Seg } from '@kete/ui';
import type { After, Attribution } from '@kete/work';
import type { Condition } from '@kete/base';
import { t } from '../../i18n/index.ts';
import type { ModelJ } from '../../shared/api.ts';
import type { Team } from '../../shared/team.tsx';
import { complete, Filter, inWords, live } from '../base/index.ts';
import type { Told } from './doing.tsx';

type When = Attribution['wake']['when'];

/** `3 days before « Due »`, in the words of who reads. */
export function afterText({ n, unit, from }: After, model: ModelJ | undefined): string {
  const many = t(unit === 'day' ? 'n_days' : 'n_hours', { n: Math.abs(n) });
  if (from === undefined) return t('wait_after', { time: many });
  const field = model?.fields.find((f) => f.key === from)?.label ?? from;
  if (n === 0) return t('wait_on_date', { field });
  return t(n < 0 ? 'wait_before_date' : 'wait_after_date', { time: many, field });
}
/** What a result must hold, in words. */
export const whenText = (when: When, told: Told[], who: Team['who']) =>
  told
    .map(({ fact, fields }) =>
      inWords(
        when.filter((c) => c.fact === fact),
        fields,
        who,
      ),
    )
    .filter(Boolean)
    .join(' · ');
export const finishedWhen = (when: When, facts: string[]): When =>
  when.filter((c) => facts.includes(c.fact) && complete(c));

/** Two steps on one result, each with its own condition, are two ways. */
export function OnlyIf({
  when,
  told,
  onChange,
}: {
  when: When;
  told: Told[];
  onChange(next: When): void;
}) {
  return told
    .filter((r) => r.fields.length)
    .map(({ fact, name, fields }) => (
      <div key={fact} className="oif">
        <h3>{told.length > 1 ? t('only_if_result', { name }) : t('only_if')}</h3>
        <Filter
          name={t('only_if_result', { name })}
          fields={fields}
          where={when.filter((c) => c.fact === fact)}
          most={5}
          impersonal
          onChange={(next: Condition[]) =>
            onChange([...when.filter((c) => c.fact !== fact), ...next.map((c) => ({ ...c, fact }))])
          }
        />
      </div>
    ));
}

export function Wait({
  after,
  source,
  onChange,
}: {
  after: After | undefined;
  source: ModelJ | undefined;
  onChange(next: After | undefined): void;
}) {
  const dates = source ? live(source).filter((f) => f.kind === 'date') : [];
  const how = !after ? 'no' : after.from === undefined ? 'after' : 'date';
  const n = Math.abs(after?.n ?? 1);
  const before = !!after && (after.n < 0 || Object.is(after.n, -0));
  const set = (patch: Partial<After>) => onChange({ n: 1, unit: 'day', ...after, ...patch });
  return (
    <div className="q">
      <h2>{t('wait_first')}</h2>
      <Seg
        name={t('wait_first')}
        value={how}
        onChange={(next) => {
          if (next === 'no') onChange(undefined);
          else if (next === 'after') onChange({ n: Math.max(n, 1), unit: after?.unit ?? 'day' });
          else onChange({ n, unit: after?.unit ?? 'day', from: dates[0]!.key });
        }}
        options={[
          ['no', t('wait_no')],
          ['after', t('wait_a_while')],
          ...(dates.length || how === 'date'
            ? [['date', t('wait_a_date')] as ['date', string]]
            : []),
        ]}
      />
      {after && (
        <div className="wt">
          <Field label={t('how_long')}>
            <input
              className="inp"
              type="number"
              min={how === 'date' ? 0 : 1}
              max={3660}
              required
              value={n}
              onChange={(e) => {
                const most = Math.min(3660, Math.round(e.target.valueAsNumber || 0));
                const next = Math.max(how === 'date' ? 0 : 1, most);
                set({ n: before ? -next : next });
              }}
            />
          </Field>
          <Field label={t('unit')}>
            <select
              className="inp"
              value={after.unit}
              onChange={(e) => set({ unit: e.target.value as After['unit'] })}
            >
              <option value="day">{t('days')}</option>
              <option value="hour">{t('hours')}</option>
            </select>
          </Field>
          {how === 'date' && (
            <>
              <Field label={t('before_or_after')}>
                <select
                  className="inp"
                  value={before ? 'before' : 'after'}
                  onChange={(e) => set({ n: e.target.value === 'before' ? -n : n })}
                >
                  <option value="after">{t('after')}</option>
                  <option value="before">{t('before')}</option>
                </select>
              </Field>
              <Field label={t('which_date')}>
                <select
                  className="inp"
                  value={after.from}
                  onChange={(e) => set({ from: e.target.value })}
                >
                  {!dates.some((f) => f.key === after.from) && (
                    <option value={after.from}>{t('to_choose')}</option>
                  )}
                  {dates.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
        </div>
      )}
      {after && <p className="tx">{t('wait_tip')}</p>}
    </div>
  );
}
