import type { Level } from '../../shared/rights.ts';
import { levelName, levelsOf } from './pages.ts';

/** How far someone goes on a page. `usual`: what they have without a rule of their own. */
export function LevelSelect({
  page,
  value,
  usual,
  name,
  busy = false,
  onChange,
}: {
  page: string;
  value: Level | null;
  usual?: string | undefined;
  /** What is set, for who does not see where it stands. */
  name: string;
  busy?: boolean;
  onChange(level: Level | null): void;
}) {
  return (
    <select
      className="inp"
      aria-label={name}
      value={value ?? ''}
      disabled={busy}
      onChange={(e) => onChange((e.target.value || null) as Level | null)}
    >
      {usual !== undefined && <option value="">{usual}</option>}
      {levelsOf(page).map((level) => (
        <option key={level} value={level}>
          {levelName(level)}
        </option>
      ))}
    </select>
  );
}
