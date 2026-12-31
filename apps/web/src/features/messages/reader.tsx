import { Field } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';

const NOBODY = 'nobody';
/** Who reads what comes: an agent, or nobody. Undefined: it is not chosen yet. */
export function ReaderPick({
  value,
  onChange,
}: {
  value: string | null | undefined;
  onChange(reader: string | null): void;
}) {
  const { agents } = useTeam();
  return (
    <Field label={t('who_reads')} help={agents.length ? undefined : t('who_reads_no_agent')}>
      <select
        className="inp"
        value={value === null ? NOBODY : (value ?? '')}
        onChange={(e) => onChange(e.target.value === NOBODY ? null : e.target.value)}
      >
        {value === undefined && (
          <option value="" disabled>
            {t('choose')}
          </option>
        )}
        {agents.map((a) => (
          <option key={a.id} value={a.id}>
            {[a.name, a.kind === 'agent' && a.agent.definition.role].filter(Boolean).join(', ')}
          </option>
        ))}
        <option value={NOBODY}>{t('who_reads_nobody')}</option>
      </select>
    </Field>
  );
}
