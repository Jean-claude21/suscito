// Where a figure comes from: the records counted, the others and why, or who wrote it.
import type { Field as FieldOf } from '@kete/base';
import { Dialog, Field, Icon, Loading, longDay, Problem } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type EntryJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import { useTeam } from '../../shared/team.tsx';
import { inWords } from '../base/index.ts';
import { type GoalJ, type PartName, useCounted, useGoalDo } from './data.ts';
import { asNumber, asText } from './numbers.ts';

export function CountedDialog(asked: { goal: GoalJ; part: PartName; onClose(): void }) {
  const { goal, part, onClose } = asked;
  const { definition: d } = goal;
  const count = part === 'goal' ? d.count : d[part]!.count;
  return count ? (
    <Dialog title={t('goal_where_from')} onClose={onClose}>
      <Records {...asked} />
    </Dialog>
  ) : (
    <ByHand {...asked} />
  );
}

function ByHand({ goal, part, onClose }: { goal: GoalJ; part: PartName; onClose(): void }) {
  const { who } = useTeam();
  const hand = goal.hands[part];
  const { unit } = part === 'goal' ? goal.definition : goal.definition[part]!;
  const [value, setValue] = useState(asText(hand?.value));
  const n = asNumber(value);
  const write = useGoalDo<number>((path, value) =>
    call('PUT', `${path}/goals/${goal.id}/figure`, { part, value }),
  );
  return (
    <Editing
      may={goal.may.write}
      title={t('goal_where_from')}
      ready={n !== null}
      onClose={onClose}
      onSave={() => write.mutateAsync(n!)}
    >
      <p>
        {hand
          ? t('goal_by_hand_since', {
              name: who(hand.by)?.name ?? t('someone_gone'),
              day: longDay(hand.on),
            })
          : t('goal_by_hand_never')}
      </p>
      {goal.may.write && (
        <Field label={unit ? t('goal_today_in', { unit }) : t('aim_now')} help={t('goal_signed')}>
          <input
            className="inp"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
      )}
    </Editing>
  );
}

function Records({ goal, part }: { goal: GoalJ; part: PartName }) {
  const { data, error } = useCounted(goal.id, part, true);
  const { data: models } = useModels();
  const { who } = useTeam();
  if (error) return <Problem error={error} />;
  if (!data || !models) return <Loading />;
  const { figure, records } = data;
  const { definition: d } = goal;
  const count = (part === 'goal' ? d.count : d[part]!.count)!;
  const model = models.find((m) => m.id === count.model);
  if (!figure) return <p>{t('goal_lost')}</p>;
  const n = { n: figure.kept, all: figure.of, table: model?.name ?? '' };
  return (
    <>
      <p>
        {model && records
          ? t(count.of === 'share' ? 'goal_counted_share' : 'goal_counted', n)
          : t('goal_counted_closed', n)}{' '}
        {t('goal_moves')}
        {figure.apart > 0 && ` ${t('goal_apart', { n: figure.apart })}`}
      </p>
      {model && records && (
        <>
          <h3>
            {t('goal_kept')} <span className="num">{records.kept.length}</span>
          </h3>
          <Lines of={records.kept.map((record) => ({ record }))} />
          {records.left.length > 0 && (
            <>
              <h3>
                {t('goal_left')} <span className="num">{records.left.length}</span>
              </h3>
              <Lines
                of={records.left.map(({ record, because }) => ({
                  record,
                  why: t('goal_needs', {
                    what: inWords([because], model.fields as FieldOf[], who),
                  }),
                }))}
              />
            </>
          )}
          {records.more && <p className="tx">{t('goal_more_records')}</p>}
        </>
      )}
    </>
  );
}

const Lines = ({ of }: { of: { record: EntryJ; why?: string }[] }) => {
  const { id: company } = useCompany();
  if (!of.length) return <p className="tx">{t('goal_none_kept')}</p>;
  return (
    <div className="lines">
      {of.map(({ record, why }) => (
        <Link
          key={record.id}
          className="line"
          to="/c/$company/base/$model/$record"
          params={{ company, model: record.model, record: record.id }}
        >
          <Icon name="file" />
          <span>
            <b>{record.title}</b>
            {why && <i>{why}</i>}
          </span>
        </Link>
      ))}
    </div>
  );
};
