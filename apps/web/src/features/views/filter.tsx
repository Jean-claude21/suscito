import type { Condition, Field, Value } from '@kete/base';
import { Button, IconButton } from '@kete/ui';
import { has, t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { RecordName } from '../base/index.ts';
import { saySpan } from '@kete/displays';

type Is = Condition['is'];
/** What makes sense for each kind, the most asked first. */
const MEANS: Record<Field['kind'], Is[]> = {
  text: ['contains', 'equal', 'filled', 'empty'],
  number: ['from', 'until', 'equal', 'filled', 'empty'],
  money: ['from', 'until', 'equal', 'filled', 'empty'],
  date: ['equal', 'from', 'until', 'filled', 'empty'],
  choice: ['any', 'filled', 'empty'],
  who: ['any', 'filled', 'empty'],
  checkbox: ['equal'],
  link: ['filled', 'empty'],
  file: ['filled', 'empty'],
};
const DAYS = [
  ['today', 'day_today'],
  ['week', 'day_week'],
  ['month', 'day_month'],
  ['year', 'day_year'],
  ['week+1', 'day_week_next'],
  ['month-1', 'day_month_last'],
  ['today-30', 'day_ago'],
  ['today+7', 'day_ahead'],
] as const;

/** How a condition compares, in the words of its kind: « from » a day is not « from » a price. */
const how = (field: Field, is: Is) => {
  const own = `is_${is}_${field.kind}`;
  return t(has(own) ? own : `is_${is}`);
};
/** `impersonal`: nobody in particular asks, so « me » means nobody. */
export const begin = (field: Field, impersonal = false): Condition => {
  const is = MEANS[field.kind][0]!;
  const value = {
    date: 'week',
    choice: [],
    who: impersonal ? [] : ['me'],
    checkbox: true,
    text: '',
  }[field.kind as string];
  return { field: field.key, is, ...(value === undefined ? {} : { value }) };
};
/** Half written, it asks nothing yet. */
export const complete = (c: Condition) =>
  ['filled', 'empty'].includes(c.is) ||
  (c.value !== undefined && c.value !== '' && !(Array.isArray(c.value) && !c.value.length));

/** The conditions of a view, all of which hold. */
export function Filter({
  fields,
  where,
  most = 20,
  impersonal = false,
  onChange,
}: {
  fields: Field[];
  where: Condition[];
  most?: number;
  impersonal?: boolean;
  onChange(next: Condition[]): void;
}) {
  const set = (at: number, next: Condition) => onChange(where.map((c, i) => (i === at ? next : c)));
  return (
    <div className="filt" role="group" aria-label={t('filter')}>
      {where.map((c, i) => {
        const field = fields.find((f) => f.key === c.field);
        if (!field) return null;
        return (
          <div key={i} className="cond">
            <select
              className="inp"
              aria-label={t('field')}
              value={c.field}
              onChange={(e) =>
                set(
                  i,
                  begin(
                    fields.find((f) => f.key === e.target.value)!,
                    impersonal,
                  ),
                )
              }
            >
              {fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            {MEANS[field.kind].length > 1 && (
              <select
                className="inp"
                aria-label={t('compares')}
                value={c.is}
                onChange={(e) => {
                  const is = e.target.value as Is;
                  const bare = is === 'filled' || is === 'empty';
                  const was = c.value ?? begin(field, impersonal).value;
                  set(i, {
                    field: c.field,
                    is,
                    ...(bare || was === undefined ? {} : { value: was }),
                  });
                }}
              >
                {[...new Set([...MEANS[field.kind], c.is])].map((is) => (
                  <option key={is} value={is}>
                    {how(field, is)}
                  </option>
                ))}
              </select>
            )}
            {c.is !== 'filled' && c.is !== 'empty' && (
              <What
                field={field}
                impersonal={impersonal}
                value={c.value}
                onChange={(value) =>
                  set(i, { ...c, value, ...(Array.isArray(value) ? { is: 'any' } : {}) })
                }
              />
            )}
            <IconButton
              icon="x"
              name={t('remove_condition', { field: field.label })}
              onClick={() => onChange(where.filter((_, n) => n !== i))}
            />
          </div>
        );
      })}
      <Button
        icon="plus"
        disabled={where.length >= most}
        onClick={() =>
          onChange([
            ...where,
            begin(
              fields.find((f) => MEANS[f.kind].length > 1 && f.key !== 'title') ?? fields[0]!,
              impersonal,
            ),
          ])
        }
      >
        {t('add_condition')}
      </Button>
    </div>
  );
}

function What({
  field,
  impersonal,
  value,
  onChange,
}: {
  field: Field;
  impersonal: boolean;
  value: Condition['value'];
  onChange(value: NonNullable<Condition['value']> | undefined): void;
}) {
  const { people, agents } = useTeam();
  const name = t('value');
  switch (field.kind) {
    case 'choice':
    case 'who': {
      const chosen = Array.isArray(value) ? value : value === undefined ? [] : [String(value)];
      const all: [string, string][] =
        field.kind === 'choice'
          ? field.options.map((o) => [o, o])
          : [
              ...(impersonal ? [] : [['me', t('me')] as [string, string]]),
              ...[
                ...people.filter((p) => impersonal || !(p.kind === 'person' && p.you)),
                ...agents,
              ].map((w): [string, string] => [w.id, w.name]),
            ];
      return (
        <span className="picks" role="group" aria-label={name}>
          {all.map(([key, label]) => {
            const on = chosen.includes(key);
            return (
              <button
                key={key}
                type="button"
                className={on ? 'on' : ''}
                aria-pressed={on}
                onClick={() => onChange(on ? chosen.filter((x) => x !== key) : [...chosen, key])}
              >
                {label}
              </button>
            );
          })}
        </span>
      );
    }
    case 'checkbox':
      return (
        <select
          className="inp"
          aria-label={name}
          value={String(value ?? true)}
          onChange={(e) => onChange(e.target.value === 'true')}
        >
          <option value="true">{t('yes')}</option>
          <option value="false">{t('no')}</option>
        </select>
      );
    case 'date': {
      const text = String(value ?? '');
      const exact = /^\d/.test(text) || !text;
      const own = !exact && !DAYS.some(([d]) => d === text);
      return (
        <>
          <select
            className="inp"
            aria-label={name}
            value={exact ? '' : text}
            onChange={(e) => onChange(e.target.value || new Date().toLocaleDateString('sv'))}
          >
            {DAYS.map(([d, label]) => (
              <option key={d} value={d}>
                {t(label)}
              </option>
            ))}
            {own && <option value={text}>{text}</option>}
            <option value="">{t('day_exact')}</option>
          </select>
          {exact && (
            <input
              className="inp"
              type="date"
              aria-label={t('day_exact')}
              value={text.slice(0, 10)}
              onChange={(e) => onChange(e.target.value || undefined)}
            />
          )}
        </>
      );
    }
    case 'number':
    case 'money':
      return (
        <input
          className="inp"
          type="number"
          step="any"
          aria-label={name}
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)}
        />
      );
    default:
      return (
        <input
          className="inp"
          aria-label={name}
          maxLength={200}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

/** The part of a chart one came from: what is shown is only that. */
export function PartName({
  field,
  part,
  step,
}: {
  field: Field;
  part: Value | null;
  step?: 'day' | 'week' | 'month' | 'quarter' | 'year' | undefined;
}) {
  const { who } = useTeam();
  if (part === null) return <>{`${field.label} : ${t('not_filled')}`}</>;
  const key = String(part);
  return (
    <>
      {`${field.label} : `}
      {field.kind === 'link' ? (
        <RecordName id={key} />
      ) : field.kind === 'who' ? (
        (who(key)?.name ?? t('someone_gone'))
      ) : field.kind === 'date' ? (
        saySpan(key, step ?? 'day')
      ) : field.kind === 'checkbox' ? (
        t(key === 'true' ? 'yes' : 'no')
      ) : (
        key
      )}
    </>
  );
}
