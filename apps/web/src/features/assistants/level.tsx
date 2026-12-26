import { Icon } from '@kete/ui';
import { t } from '../../i18n/index.ts';

export type Level = 'read' | 'propose' | 'write';
export const LEVELS: Level[] = ['read', 'propose', 'write'];

/** How far it may go, each said in full: it is the one thing to decide here. */
export function LevelChoice({
  value,
  onChange,
  only,
}: {
  value: Level;
  onChange(level: Level): void;
  /** Who only reads cannot let more be done. */
  only?: boolean;
}) {
  return (
    <fieldset className="lvl">
      <legend>{t('assistant_may')}</legend>
      {LEVELS.map((level) => (
        <label key={level}>
          <input
            type="radio"
            name="level"
            checked={value === level}
            disabled={only && level !== 'read'}
            onChange={() => onChange(level)}
          />
          <span>
            <b>{t(`may_${level}`)}</b>
            <i>{t(`may_${level}_tip`)}</i>
          </span>
        </label>
      ))}
      {only && <p className="tx">{t('may_reader')}</p>}
    </fieldset>
  );
}

const LOGOS: Record<string, string> = {
  'claude.ai': '/logos/claude.svg',
  'claude.com': '/logos/claude.svg',
  'chatgpt.com': '/logos/openai.svg',
};
/** By where it comes back to, never by the name it gives itself: anyone may take a name. */
export const AssistantLogo = ({ host }: { host: string | null }) => {
  const logo = host && LOGOS[host];
  return logo ? (
    <img src={logo} alt="" width={20} height={20} className="logo" />
  ) : (
    <Icon name="plug" size={20} />
  );
};
