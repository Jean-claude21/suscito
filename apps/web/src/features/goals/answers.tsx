import { Field } from '@kete/ui';
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { call, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import { useTeam } from '../../shared/team.tsx';
import { type GoalJ, useGoalDo } from './data.ts';

/** One among a few, each with what it means. */
export function Choices<const V extends string>({
  name,
  value,
  of,
  onChange,
}: {
  name: string;
  value: V;
  /** The last one says that it cannot be chosen; its words then say why. */
  of: readonly (readonly [NoInfer<V>, string, string, boolean?])[];
  onChange(next: NoInfer<V>): void;
}) {
  return (
    <div className="gl-ch" role="group" aria-label={name}>
      {of.map(([key, title, tip, shut]) => (
        <button
          key={key}
          type="button"
          className={key === value ? 'on' : ''}
          aria-pressed={key === value}
          disabled={!!shut}
          onClick={() => onChange(key)}
        >
          <b>{title}</b>
          <i>{tip}</i>
        </button>
      ))}
    </div>
  );
}

const useSay = (goal: string) =>
  useGoalDo<{ how: string; text: string }>((path, said) =>
    call('POST', `${path}/goals/${goal}/say`, said),
  );

const ANSWERS = [
  ['yes', 'goal_yes'],
  ['if', 'goal_if'],
  ['no', 'goal_no'],
] as const;
/** Anyone who sees a goal says what they think of it. */
export function Answer({ goal, onClose }: { goal: GoalJ; onClose(): void }) {
  const [how, setHow] = useState<'yes' | 'if' | 'no'>('yes');
  const [text, setText] = useState('');
  const say = useSay(goal.id);
  return (
    <Editing
      may
      title={t('goal_answer')}
      action={t('send')}
      ready={how === 'yes' || !!text.trim()}
      onClose={onClose}
      onSave={() => say.mutateAsync({ how, text })}
    >
      <p>{goal.definition.text}</p>
      <fieldset className="gl-rad">
        <legend>{t('goal_your_answer')}</legend>
        {ANSWERS.map(([key, word]) => (
          <label key={key}>
            <input
              type="radio"
              name="how"
              value={key}
              checked={how === key}
              onChange={() => setHow(key)}
            />
            {t(word)}
          </label>
        ))}
      </fieldset>
      <Field label={t(how === 'yes' ? 'goal_why_may' : 'goal_why')}>
        <textarea
          className="inp"
          rows={3}
          maxLength={1000}
          placeholder={t('goal_why_ex')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <p className="tx">{t('goal_no_is_useful')}</p>
    </Editing>
  );
}

/** Who leads says what comes of it. */
export function AnswerBack({ goal, onClose }: { goal: GoalJ; onClose(): void }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const go = useNavigate();
  const [how, setHow] = useState<'kept' | 'changed' | 'paused'>('kept');
  const [text, setText] = useState('');
  const say = useSay(goal.id);
  const last = goal.last!;
  return (
    <Editing
      may
      title={t('answer_to', { name: who(last.who)?.name ?? t('someone_gone') })}
      action={t('send')}
      ready={!!text.trim()}
      onClose={onClose}
      onSave={() =>
        say.mutateAsync({ how, text }).then(() => {
          if (how === 'changed')
            void go({
              to: '/c/$company/objectives/$goal',
              params: { company, goal: goal.id },
              search: { show: 'edit' },
            });
        })
      }
    >
      <p>« {last.text} »</p>
      <Choices
        name={t('goal_decision')}
        value={how}
        onChange={setHow}
        of={[
          ['kept', t('goal_keep'), t('goal_keep_tip')],
          ['changed', t('goal_change'), t('goal_change_tip')],
          ['paused', t('goal_pause'), t('goal_pause_tip')],
        ]}
      />
      <Field label={t('goal_your_answer')}>
        <textarea
          className="inp"
          rows={2}
          maxLength={1000}
          placeholder={t('goal_back_ex')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
    </Editing>
  );
}
