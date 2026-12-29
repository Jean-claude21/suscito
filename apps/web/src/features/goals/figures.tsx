import { Field } from '@kete/ui';
import { useState } from 'react';
import { call } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import type { BetJ } from './bets-data.ts';
import { useGoalDo } from './data.ts';
import { asNumber, asText } from './numbers.ts';

/** A whole number of things. */
export const asCases = (text: string) => {
  const n = asNumber(text);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
};

/** What no record tells: how many times it was done, and what came of it. */
export function FiguresDialog({ bet, onClose }: { bet: BetJ; onClose(): void }) {
  const { did, count, what, unit } = bet.definition;
  const [done, setDone] = useState(asText(bet.hands.did ?? 0));
  const [value, setValue] = useState(asText(bet.hands.since?.value));
  const [cases, setCases] = useState(asText(bet.hands.since?.cases));
  const save = useGoalDo<object>((path, figures) =>
    call('PUT', `${path}/bets/${bet.id}/figures`, figures),
  );
  const measured = value.trim() || cases.trim();
  const since = { value: asNumber(value), cases: asCases(cases) };
  const fine =
    (!did || asCases(done) !== null) &&
    (count || !measured || (since.value !== null && since.cases !== null));
  return (
    <Editing
      may
      title={t('bet_write_figures')}
      ready={!!fine}
      onClose={onClose}
      onSave={() =>
        save.mutateAsync({
          ...(did && { did: asCases(done) }),
          ...(!count && measured && { since }),
        })
      }
    >
      {did && (
        <Field
          label={t('bet_done_so_far', { what: did.text })}
          help={t('bet_out_of', { n: did.target })}
        >
          <input
            className="inp"
            inputMode="numeric"
            value={done}
            onChange={(e) => setDone(e.target.value)}
          />
        </Field>
      )}
      {!count && (
        <div className="two">
          <Field label={`${what}${unit ? ` (${unit})` : ''}`}>
            <input
              className="inp"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <Field label={t('bet_how_many')} help={t('bet_how_many_tip')}>
            <input
              className="inp"
              inputMode="numeric"
              value={cases}
              onChange={(e) => setCases(e.target.value)}
            />
          </Field>
        </div>
      )}
    </Editing>
  );
}
