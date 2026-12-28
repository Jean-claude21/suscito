import { Button, Field, longDay, number } from '@kete/ui';
import type { Objective } from '@kete/work';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { Editing } from '../agents/index.ts';

/** How far one is, from none to all of it. */
const reached = ({ now, target }: Objective) =>
  target ? Math.round(Math.min(Math.max(now / target, 0), 1) * 100) : 0;

/** What one wants to reach, and how far it is when it is counted. */
export function Aim({ of }: { of: Objective }) {
  const { text, now, target, unit, by } = of;
  const when = by && t('aim_by', { day: longDay(by) });
  return (
    <div className="aim">
      <p>{text}</p>
      {target !== undefined && (
        <div
          className="aim-bar"
          role="progressbar"
          aria-label={t('objective')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={reached(of)}
        >
          <i style={{ width: `${reached(of)}%` }} />
        </div>
      )}
      {(target !== undefined || when) && (
        <p className="tx">
          {[
            target !== undefined &&
              `${t('aim_reached', { now: number(now), target: number(target) })} ${unit}`.trim(),
            when,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
    </div>
  );
}

const asNumber = (text: string) => Number(text.replace(/\s/g, '').replace(',', '.'));

/** Writes it: the sentence, then what makes it countable. */
export function AimForm({
  of,
  onClose,
  onSave,
  required = false,
  may,
}: {
  may: boolean;
  of: Objective | null;
  onClose(): void;
  onSave(next: Objective | null): Promise<unknown>;
  required?: boolean;
}) {
  const [text, setText] = useState(of?.text ?? '');
  const [now, setNow] = useState(of ? String(of.now) : '0');
  const [target, setTarget] = useState(of?.target === undefined ? '' : String(of.target));
  const [unit, setUnit] = useState(of?.unit ?? '');
  const [by, setBy] = useState(of?.by ?? '');
  const counted = target.trim() !== '';
  const fine = !counted || (asNumber(target) > 0 && Number.isFinite(asNumber(now || '0')));
  return (
    <Editing
      title={t('objective')}
      may={may}
      onClose={onClose}
      ready={!!text.trim() && fine}
      onSave={() =>
        onSave({
          text,
          now: counted ? asNumber(now || '0') : 0,
          unit: counted ? unit : '',
          ...(counted && { target: asNumber(target) }),
          ...(by && { by }),
        })
      }
      onRemove={of && !required ? () => onSave(null) : undefined}
    >
      <Field label={t('aim_text')}>
        <textarea
          className="inp"
          rows={2}
          maxLength={300}
          required
          placeholder={t('aim_text_ex')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <div className="thirds">
        <Field label={t('aim_target')}>
          <input
            className="inp"
            inputMode="decimal"
            value={target}
            placeholder="60"
            onChange={(e) => setTarget(e.target.value)}
          />
        </Field>
        <Field label={t('aim_unit')}>
          <input
            className="inp"
            maxLength={40}
            value={unit}
            disabled={!counted}
            placeholder={t('aim_unit_ex')}
            onChange={(e) => setUnit(e.target.value)}
          />
        </Field>
        <Field label={t('aim_now')}>
          <input
            className="inp"
            inputMode="decimal"
            value={now}
            disabled={!counted}
            onChange={(e) => setNow(e.target.value)}
          />
        </Field>
      </div>
      <Field label={t('aim_day')}>
        <input className="inp" type="date" value={by} onChange={(e) => setBy(e.target.value)} />
      </Field>
      {!fine && <p className="err">{t('aim_number')}</p>}
    </Editing>
  );
}

/** Nothing aimed at yet: a way to say it, for who may. */
export const NoAim = ({ onSet, may }: { onSet(): void; may: boolean }) => (
  <div className="aim">
    <p className="tx">{t('no_objective')}</p>
    {may && <Button onClick={onSet}>{t('set_objective')}</Button>}
  </div>
);
