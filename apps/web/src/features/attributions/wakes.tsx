// What wakes an attribution: a record or an hour, and results given before it.
import { Icon, IconButton, Seg } from '@kete/ui';
import type { Attribution, Start } from '@kete/work';
import { t } from '../../i18n/index.ts';
import { type AttributionJ, useModels } from '../../shared/api.ts';
import type { Team } from '../../shared/team.tsx';
import { newStart, StartEditor } from './start.tsx';

type Wake = Attribution['wake'];

export function Wakes({
  team,
  others,
  wake,
  onChange,
}: {
  team: Team;
  others: AttributionJ[];
  wake: Wake;
  onChange(next: Wake): void;
}) {
  const { data: models = [] } = useModels();
  const { facts, start, mode } = wake;
  const { start: _, ...bare } = wake;
  const setStart = (next: Start | undefined) => onChange({ ...bare, ...(next && { start: next }) });
  const all = [...team.outsideFacts, ...others.map((a) => a.definition.result.fact)];
  const free = all.filter((f) => !facts.includes(f));
  return (
    <>
      <h2>{t('what_wakes_it')}</h2>
      {start && (
        <StartEditor start={start} onChange={setStart} onRemove={() => setStart(undefined)} />
      )}
      {facts.map((f) => {
        const from = others.find((a) => a.definition.result.fact === f);
        const lost = !from && !team.outsideFacts.includes(f);
        return (
          <div key={f} className="lk">
            <span className="xt">
              <Icon name={f === 'message' ? 'mail' : 'arrow'} size={13} />
            </span>
            <span>
              <b>{team.factName(f)}</b>
              <i className={lost ? 'warn' : ''}>
                {from
                  ? `${team.holding(from.definition.holder.id)?.name ?? ''}, ${from.definition.name}`
                  : lost
                    ? t('nobody_gives')
                    : t('from_outside')}
              </i>
            </span>
            <IconButton
              small
              icon="x"
              name={t('remove_wake', { name: team.factName(f) })}
              onClick={() => onChange({ ...wake, facts: facts.filter((x) => x !== f) })}
            />
          </div>
        );
      })}
      {(free.length > 0 || !start) && facts.length < 8 && (
        <select
          className="inp"
          aria-label={t('add_wake')}
          value=""
          required={!facts.length && !start}
          onChange={(e) => {
            const chosen = e.target.value;
            if (chosen === ':record') setStart(newStart.record(models));
            else if (chosen === ':time') setStart(newStart.time());
            else if (chosen) onChange({ ...wake, facts: [...facts, chosen] });
          }}
        >
          <option value="">{t(facts.length || start ? 'add_wake' : 'choose')}</option>
          {!start && models.length > 0 && <option value=":record">{t('when_record')}</option>}
          {!start && <option value=":time">{t('when_time')}</option>}
          {free.map((f) => (
            <option key={f} value={f}>
              {team.factName(f)}
            </option>
          ))}
        </select>
      )}
      {facts.length > 1 && (
        <Seg
          name={t('when_to_start')}
          value={mode}
          onChange={(next) => onChange({ ...wake, mode: next })}
          options={[
            ['any', t('wake_any')],
            ['all', t('wake_all')],
          ]}
        />
      )}
    </>
  );
}
