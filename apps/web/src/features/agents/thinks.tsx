import { Field } from '@kete/ui';
import type { AgentDefinition } from '@kete/work';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { PROGRAMS } from '../machines/index.ts';

/** On which of the person's machines it thinks, and with which subscription. */
export function Thinks({
  value,
  onChange,
}: {
  value: AgentDefinition['thinks'];
  onChange(value: AgentDefinition['thinks']): void;
}) {
  const { me } = useCompany();
  const { place, program } = value ?? {};
  const at = me.machines.find((m) => m.id === place);
  const programs = [...new Set((place ? (at ? [at] : []) : me.machines).flatMap((m) => m.agents))];
  if (program && !programs.includes(program)) programs.push(program);
  return (
    <>
      <div className="two">
        <Field label={t('machine')}>
          <select
            className="inp"
            value={place ?? ''}
            onChange={(e) => onChange(e.target.value ? { place: e.target.value } : {})}
          >
            <option value="">{t('any_machine')}</option>
            {me.machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            {place && !at && <option value={place}>{t('machine_removed')}</option>}
          </select>
        </Field>
        <Field label={t('subscription')}>
          <select
            className="inp"
            value={program ?? ''}
            onChange={(e) =>
              onChange({
                ...(place && { place }),
                ...(e.target.value && { program: e.target.value }),
              })
            }
          >
            <option value="">{t('any_subscription')}</option>
            {programs.map((id) => (
              <option key={id} value={id}>
                {PROGRAMS[id]?.name ?? id}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {place && !at && <p className="warn">{t('machine_removed_tip')}</p>}
    </>
  );
}
