import { currentLocale, t } from '../i18n/index.ts';

// The first of January 2024 was a Monday.
export const weekday = (n: number, how: 'long' | 'short' = 'long') =>
  new Date(2024, 0, n).toLocaleDateString(currentLocale(), { weekday: how });
export const hourText = (n: number) =>
  currentLocale() === 'fr'
    ? `${n} h`
    : new Date(2024, 0, 1, n).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
/** `America/New_York` is New York to whoever lives there. */
export const town = (zone: string) => zone.split('/').at(-1)!.replace(/_/g, ' ');
export const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Some days of the week, Monday first. */
export function WeekDays({ days, onChange }: { days: number[]; onChange(next: number[]): void }) {
  return (
    <span className="picks" role="group" aria-label={t('which_days')}>
      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
        <button
          key={d}
          type="button"
          className={days.includes(d) ? 'on' : ''}
          aria-pressed={days.includes(d)}
          aria-label={weekday(d)}
          onClick={() =>
            onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())
          }
        >
          {weekday(d, 'short')}
        </button>
      ))}
    </span>
  );
}

/** An hour of the day. */
export function HourChoice({
  value,
  onChange,
  not,
  ...more
}: {
  value: number;
  onChange(next: number): void;
  /** One that makes no sense here. */
  not?: number;
  id?: string;
}) {
  return (
    <select
      {...more}
      className="inp"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {Array.from({ length: 24 }, (_, h) => (
        <option key={h} value={h} disabled={h === not}>
          {hourText(h)}
        </option>
      ))}
    </select>
  );
}
