import type { ModelJ } from '../../shared/api.ts';
import { Field, IconButton, Icon, Seg } from '@kete/ui';
import type { Attribution, Start } from '@kete/work';
import { useModels } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';
import { begin, complete, Filter } from '../views/index.ts';

type OfRecord = Extract<Start, { on: 'record' }>;
type OfTime = Extract<Start, { on: 'time' }>;

const lang = () => currentLocale();
const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
// The first of January 2024 was a Monday.
const day = (n: number, weekday: 'long' | 'short' = 'long') =>
  new Date(2024, 0, n).toLocaleDateString(lang(), { weekday });
const hour = (n: number) =>
  lang() === 'fr'
    ? `${n} h`
    : new Date(2024, 0, 1, n).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
/** `America/New_York` is New York to whoever lives there. */
const town = (zone: string) => zone.split('/').at(-1)!.replace(/_/g, ' ');
const list = (words: string[]) =>
  new Intl.ListFormat(lang(), { type: 'conjunction' }).format(words);

export const newStart = {
  record: (models: ModelJ[]): OfRecord => ({
    on: 'record',
    model: models[0]!.id,
    change: 'created',
    where: [],
  }),
  time: (): OfTime => ({ on: 'time', every: 'day', hour: 9, days: [], zone: myZone() }),
};
/** What is half chosen asks nothing: it is not kept. */
export const finished = (start: Start): Start =>
  start.on === 'record' ? { ...start, where: start.where.filter(complete) } : start;
export const isReady = (start: Start) =>
  start.on === 'record' || !['week', 'month'].includes(start.every) || start.days.length > 0;

export function timeText({ every, hour: h, days, zone }: OfTime): string {
  const at = hour(h);
  const text =
    every === 'hour'
      ? t('every_hour')
      : every === 'day'
        ? t('every_day_at', { at })
        : every === 'week'
          ? t('every_week_at', { days: list(days.map((d) => day(d))), at })
          : days[0] === 31
            ? t('every_month_end_at', { at })
            : t('every_month_at', { n: days[0] ?? 1, at });
  return zone === myZone() ? text : `${text} (${town(zone)})`;
}

function recordText(start: OfRecord, model: ModelJ | undefined): string {
  if (!model) return t('model_gone');
  const field = model.fields.find((f) => f.key === start.field);
  const only = start.where.length === 1 ? start.where[0]! : undefined;
  if (start.change === 'changed' && field && only?.field === field.key && Array.isArray(only.value))
    if (field.kind === 'choice')
      return t('record_becomes', {
        model: model.name,
        field: field.label,
        value: only.value.join(', '),
      });
  const text =
    start.change === 'created'
      ? t('record_created', { model: model.name })
      : field
        ? t('record_field', { model: model.name, field: field.label })
        : t('record_changed', { model: model.name });
  return start.where.length ? `${text}, ${t('n_conditions', { n: start.where.length })}` : text;
}

/** What starts an attribution, in a few words. */
export function useStartText() {
  const { data: models } = useModels();
  return (start: Start) =>
    start.on === 'time'
      ? timeText(start)
      : models
        ? recordText(
            start,
            models.find((m) => m.id === start.model),
          )
        : '…';
}
/** Everything that wakes an attribution, in a few words each. */
export function useWakes(factName: (fact: string) => string) {
  const text = useStartText();
  return ({ facts, start }: Attribution['wake']) => [
    ...(start ? [text(start)] : []),
    ...facts.map(factName),
  ];
}
export const startIcon = (start: Start) => (start.on === 'time' ? 'clock' : 'table');

/** Chooses when it starts by itself. */
export function StartEditor({
  start,
  onChange,
  onRemove,
}: {
  start: Start;
  onChange(next: Start): void;
  onRemove(): void;
}) {
  const text = useStartText();
  return (
    <div className="stt">
      <div className="lk">
        <span className="xt">
          <Icon name={startIcon(start)} size={13} />
        </span>
        <span>
          <b>{isReady(start) ? text(finished(start)) : t('to_choose')}</b>
          <i>{t('opens_a_case')}</i>
        </span>
        <IconButton
          small
          icon="x"
          name={t('remove_wake', { name: isReady(start) ? text(finished(start)) : '' })}
          onClick={onRemove}
        />
      </div>
      {start.on === 'record' ? (
        <RecordStart start={start} onChange={onChange} />
      ) : (
        <TimeStart start={start} onChange={onChange} />
      )}
    </div>
  );
}

function RecordStart({ start, onChange }: { start: OfRecord; onChange(next: Start): void }) {
  const { data: models = [] } = useModels();
  const model = models.find((m) => m.id === start.model);
  const { field: chosen, ...bare } = start;
  return (
    <>
      <Field label={t('which_records')}>
        <select
          className="inp"
          value={model ? start.model : ''}
          onChange={(e) => onChange({ ...bare, model: e.target.value, where: [] })}
        >
          {!model && <option value="">{t('model_gone')}</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </Field>
      <Seg
        name={t('when_to_start')}
        value={start.change}
        onChange={(change) => onChange({ ...bare, change, where: [] })}
        options={[
          ['created', t('is_created')],
          ['changed', t('is_changed')],
        ]}
      />
      {model && start.change === 'changed' && (
        <Field label={t('which_field')}>
          <select
            className="inp"
            value={chosen ?? ''}
            onChange={(e) => {
              const field = model.fields.find((f) => f.key === e.target.value);
              // « Becomes » is what one most often means of these.
              const becomes = field && ['choice', 'who', 'checkbox'].includes(field.kind);
              onChange({
                ...bare,
                ...(field ? { field: field.key } : {}),
                where: becomes ? [begin(field, true)] : [],
              });
            }}
          >
            <option value="">{t('any_field')}</option>
            {model.fields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {model && (
        <>
          <h3>{t('only_if')}</h3>
          <Filter
            fields={model.fields}
            where={start.where}
            most={10}
            impersonal
            onChange={(where) => onChange({ ...start, where })}
          />
        </>
      )}
    </>
  );
}

/** How often, and at what hour. */
export function TimeStart({ start, onChange }: { start: OfTime; onChange(next: OfTime): void }) {
  const { days } = start;
  return (
    <>
      <Seg
        name={t('how_often')}
        value={start.every}
        onChange={(every) =>
          onChange({ ...start, every, days: { week: [1], month: [1], day: [], hour: [] }[every] })
        }
        options={[
          ['hour', t('each_hour')],
          ['day', t('each_day')],
          ['week', t('each_week')],
          ['month', t('each_month')],
        ]}
      />
      {start.every === 'week' && (
        <span className="picks" role="group" aria-label={t('which_days')}>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button
              key={d}
              type="button"
              className={days.includes(d) ? 'on' : ''}
              aria-pressed={days.includes(d)}
              aria-label={day(d)}
              onClick={() =>
                onChange({
                  ...start,
                  days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort(),
                })
              }
            >
              {day(d, 'short')}
            </button>
          ))}
        </span>
      )}
      {start.every !== 'hour' && (
        <div className="two">
          {start.every === 'month' && (
            <Field label={t('which_day')}>
              <select
                className="inp"
                value={days[0]}
                onChange={(e) => onChange({ ...start, days: [Number(e.target.value)] })}
              >
                {Array.from({ length: 30 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
                <option value={31}>{t('last_day')}</option>
              </select>
            </Field>
          )}
          <Field label={t('at_what_hour')}>
            <select
              className="inp"
              value={start.hour}
              onChange={(e) => onChange({ ...start, hour: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {hour(h)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <p className="tx">{t('hour_of', { zone: town(start.zone) })}</p>
    </>
  );
}
