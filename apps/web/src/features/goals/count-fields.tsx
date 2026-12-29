// What is counted: a table, how, since when, and which of its records.
import type { Count } from '@kete/goals';
import { Field } from '@kete/ui';
import { type ModelJ, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Filter, live } from '../base/index.ts';

const HOW = ['count', 'sum', 'average', 'share'] as const;
const adding = (m: ModelJ) => live(m).filter((f) => f.kind === 'number' || f.kind === 'money');

/** Whether it can be counted as it is written. */
export const counts = (c: Count) =>
  c.of === 'share' ? c.good.length > 0 : c.of === 'count' || !!c.field;

/** The sign of what is added up, when it is money. */
export function signOf(count: Count, models: ModelJ[]): string | undefined {
  const field = models.find((m) => m.id === count.model)?.fields.find((f) => f.key === count.field);
  if (field?.kind !== 'money') return undefined;
  const { currency } = field as { currency: string };
  return new Intl.NumberFormat('fr', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  })
    .formatToParts(0)
    .find((p) => p.type === 'currency')?.value;
}

export function CountFields({
  count,
  start,
  onChange,
}: {
  count: Count | null;
  /** The day the goal begins, said where it matters. */
  start: string;
  onChange(next: Count | null): void;
}) {
  const { data: models = [] } = useModels();
  const model = models.find((m) => m.id === count?.model);
  const numbers = model ? adding(model) : [];
  const days = model ? live(model).filter((f) => f.kind === 'date') : [];
  const set = (next: Partial<Count>) => count && onChange({ ...count, ...next });
  return (
    <>
      <div className="two">
        <Field label={t('goal_counted_in')}>
          <select
            className="inp"
            value={count?.model ?? ''}
            onChange={(e) =>
              onChange(
                e.target.value ? { model: e.target.value, of: 'count', where: [], good: [] } : null,
              )
            }
          >
            <option value="">{t('goal_by_hand')}</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            {count && !model && <option value={count.model}>{t('goal_closed_table')}</option>}
          </select>
        </Field>
        {count && model && (
          <Field label={t('goal_we_count')}>
            <select
              className="inp"
              value={count.of}
              onChange={(e) => {
                const of = e.target.value as Count['of'];
                const { field, ...rest } = count;
                const added = of === 'sum' || of === 'average';
                onChange({
                  ...rest,
                  of,
                  good: of === 'share' ? count.good : [],
                  ...(added && numbers[0] && { field: field ?? numbers[0].key }),
                });
              }}
            >
              {HOW.filter((h) => numbers.length || h === 'count' || h === 'share').map((h) => (
                <option key={h} value={h}>
                  {t(`goal_of_${h}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {count && model && (count.of === 'sum' || count.of === 'average') && (
          <Field label={t('goal_field')}>
            <select
              className="inp"
              value={count.field}
              onChange={(e) => set({ field: e.target.value })}
            >
              {numbers.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {count && model && days.length > 0 && (
          <Field label={t('goal_since')}>
            <select
              className="inp"
              value={count.since ?? ''}
              onChange={(e) => {
                const next = { ...count, since: e.target.value };
                if (!next.since) delete (next as Partial<Count>).since;
                onChange(next);
              }}
            >
              <option value="">{t('goal_whenever')}</option>
              {days.map((f) => (
                <option key={f.key} value={f.key}>
                  {t('goal_since_field', { field: f.label, day: start })}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {count && model && (
        <fieldset className="gl-only">
          <legend>{t(count.of === 'share' ? 'goal_among' : 'goal_only')}</legend>
          <Filter
            impersonal
            fields={live(model)}
            most={10}
            name={t(count.of === 'share' ? 'goal_among' : 'goal_only')}
            where={count.where}
            onChange={(where) => set({ where })}
          />
        </fieldset>
      )}
      {count && model && count.of === 'share' && (
        <fieldset className="gl-only">
          <legend>{t('goal_good_one')}</legend>
          <Filter
            impersonal
            fields={live(model)}
            most={10}
            name={t('goal_good_one')}
            where={count.good}
            onChange={(good) => set({ good })}
          />
        </fieldset>
      )}
    </>
  );
}
