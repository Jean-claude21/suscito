import type { Freeze } from '@kete/base';
import { Button, Field, IconButton } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import type { Draft } from './drafts.ts';
import { Picks } from './field-settings.tsx';

/** From which steps a record no longer changes, and what is still written then. */
export function FreezeEditor({
  drafts,
  freeze,
  onChange,
}: {
  drafts: Draft[];
  freeze: Freeze | null;
  onChange(next: Freeze | null): void;
}) {
  const steps = drafts.filter(
    (d): d is Extract<Draft, { kind: 'choice' }> =>
      d.kind === 'choice' && !d.multiple && !d.show && !!d.label.trim(),
  );
  const step = steps.find((d) => d.id === freeze?.field);
  // What is worked out follows what it reads: there is nothing to leave open.
  const others = drafts.filter(
    (d) =>
      d.id !== freeze?.field && d.label.trim() && d.kind !== 'serial' && !('calc' in d && d.calc),
  );
  return (
    <section className="arules" aria-label={t('freeze')}>
      <h3>{t('freeze')}</h3>
      {!freeze && <p className="tx">{t(steps.length ? 'freeze_tip' : 'freeze_no_step')}</p>}
      {freeze && step ? (
        <div className="arule">
          <div>
            <Field label={t('freeze_field')}>
              <select
                className="inp"
                value={step.id}
                onChange={(e) => onChange({ field: e.target.value, at: [], open: [] })}
              >
                {steps.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>
            <IconButton icon="trash" name={t('freeze_remove')} onClick={() => onChange(null)} />
          </div>
          <div>
            <h4>{t('freeze_at')}</h4>
            <Picks
              name={t('freeze_at')}
              all={step.options.filter((o) => o.trim()).map((o) => [o, o])}
              chosen={freeze.at}
              onChange={(at) => onChange({ ...freeze, at })}
            />
          </div>
          <div>
            <h4>{t('freeze_open')}</h4>
            <Picks
              name={t('freeze_open')}
              all={others.map((d) => [d.id, d.label])}
              chosen={freeze.open}
              onChange={(open) => onChange({ ...freeze, open })}
            />
          </div>
        </div>
      ) : (
        steps.length > 0 && (
          <Button
            icon="lock"
            onClick={() => {
              const first = steps.find((d) => d.step) ?? steps[0]!;
              onChange({ field: first.id, at: [], open: [] });
            }}
          >
            {t('freeze_add')}
          </Button>
        )
      )}
    </section>
  );
}
