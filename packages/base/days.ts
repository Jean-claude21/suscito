const DAY = 86_400_000;
const text = (d: Date) => d.toISOString().slice(0, 10);

/** The day it is somewhere else than here is given by who asks; without it, the day of the server. */
const today = () => text(new Date());

export interface DayRange {
  first: string;
  last: string;
  /** With an hour: compared as it is written. */
  exact: boolean;
}

/**
 * A date as a person means it: a day, a moment, or `today`, `week`, `month`, `year`, before or after
 * now (`today+7`, `month-1`). Always the first and the last day of what is meant. Weeks begin on Monday.
 */
export function dayRange(value: string, now = today()): DayRange | undefined {
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value)) {
    const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(day.getTime()) || text(day) !== value.slice(0, 10)) return undefined;
    return { first: value, last: value, exact: value.length > 10 };
  }
  const m = /^(today|week|month|year)([+-]\d{1,4})?$/.exec(value);
  if (!m) return undefined;
  const n = Number(m[2] ?? 0);
  const at = new Date(`${now}T00:00:00Z`);
  const [y, month] = [at.getUTCFullYear(), at.getUTCMonth()];
  const from = (first: number, after: number): DayRange => ({
    first: text(new Date(first)),
    last: text(new Date(after - DAY)),
    exact: false,
  });
  switch (m[1]) {
    case 'today':
      return from(at.getTime() + n * DAY, at.getTime() + (n + 1) * DAY);
    case 'week': {
      const monday = at.getTime() - ((at.getUTCDay() + 6) % 7) * DAY + n * 7 * DAY;
      return from(monday, monday + 7 * DAY);
    }
    case 'month':
      return from(Date.UTC(y, month + n, 1), Date.UTC(y, month + n + 1, 1));
    default:
      return from(Date.UTC(y + n, 0, 1), Date.UTC(y + n + 1, 0, 1));
  }
}
