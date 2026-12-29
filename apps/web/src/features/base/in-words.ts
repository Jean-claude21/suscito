import type { Condition, Field } from '@kete/base';
import { currentLocale, t } from '../../i18n/index.ts';
import { DAYS, how } from './filter.tsx';

function dayInWords(value: string): string {
  const known = DAYS.find(([key]) => key === value);
  if (known) return t(known[1]);
  const m = /^(today|week|month|year)([+-]\d+)?$/.exec(value);
  if (m)
    return new Intl.RelativeTimeFormat(currentLocale(), { numeric: 'auto' }).format(
      Number(m[2] ?? 0),
      m[1] === 'today' ? 'day' : (m[1] as 'week'),
    );
  return new Date(`${value.slice(0, 10)}T00:00`).toLocaleDateString(currentLocale(), {
    dateStyle: 'medium',
  });
}

/** What is asked of a list, as one would say it: « Step is Planned, Under way ». */
export function inWords(
  where: Condition[],
  fields: Field[],
  who: (id: string) => { name: string } | undefined,
): string {
  const one = (field: Field, value: string | number | boolean) => {
    if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
    if (typeof value === 'number') return value.toLocaleString(currentLocale());
    if (field.kind === 'date') return dayInWords(value);
    if (field.kind === 'who') return value === 'me' ? t('me') : (who(value)?.name ?? '');
    return value;
  };
  return where
    .flatMap((c) => {
      const field = fields.find((f) => f.key === c.field);
      if (!field) return [];
      const said = c.than
        ? (fields.find((f) => f.key === c.than)?.label ?? '')
        : [c.value ?? []]
            .flat()
            .map((v) => one(field, v))
            .join(', ');
      return `${field.label} ${how(field, c.is)} ${said}`.trim();
    })
    .join(' · ');
}
