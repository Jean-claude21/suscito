// What one concludes, from what was written before it began.
import type { Decision, Verdict } from '@kete/goals';
import { Button, Field, FormError, Icon, tell } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Choices } from './answers.tsx';
import { type BetJ, DECISION, VERDICT } from './bets-data.ts';
import { type GoalJ, useGoalDo } from './data.ts';

type Next = Decision | 'more';
const NEXT: Record<Verdict, Next> = { yes: 'keep', no: 'stop', early: 'more', cant: 'more' };

/** The agents one may teach: all of them for who manages, else those of the place. */
function usePupils(bet: BetJ) {
  const { mayManage } = useCompany();
  const { agents, teams, work } = useTeam();
  const { place } = bet;
  const members = (place.kind === 'team' ? teams : (work?.projects ?? [])).find(
    (p) => p.id === place.id,
  )?.definition.members;
  return agents.filter((a) => mayManage || members?.some((m) => m.id === a.id));
}

export function Closing({
  bet: b,
  goal,
  today,
  onClose,
}: {
  bet: BetJ;
  goal: GoalJ | undefined;
  today: string;
  onClose: (() => void) | undefined;
}) {
  const { id: company } = useCompany();
  const { judged, definition: d } = b;
  const broken = !!goal?.guard?.broken;
  const pupils = usePupils(b);
  const go = useNavigate();
  const usual = (v: Verdict): Next => (v === 'yes' && broken ? 'change' : NEXT[v]);
  // Until one chooses, what is proposed follows the figures: a limit may be passed meanwhile.
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [chosen, setNext] = useState<Next | null>(null);
  const said = verdict && judged.allowed.includes(verdict) ? verdict : judged.proposed;
  const next = chosen === 'keep' && said !== 'yes' ? usual(said) : (chosen ?? usual(said));
  const [lesson, setLesson] = useState('');
  const [told, setTold] = useState(() =>
    pupils.filter((a) => a.id === d.who.id || a.id === b.by.id).map((a) => a.id),
  );
  const [to, setTo] = useState('');
  const save = useGoalDo<void>((path) =>
    next === 'more'
      ? call('PUT', `${path}/bets/${b.id}/review`, { to, why: lesson })
      : call('POST', `${path}/bets/${b.id}/close`, {
          verdict: said,
          decision: next,
          lesson,
          agents: told,
        }),
  );
  const verdicts = (Object.keys(VERDICT) as Verdict[]).map((v) => {
    const open = judged.allowed.includes(v);
    const why = open
      ? t(`bet_${v}_tip`)
      : t(judged.few ? 'bet_too_few' : v === 'yes' ? 'bet_not_held' : 'bet_is_held');
    return [v, t(VERDICT[v][0]), why, !open] as const;
  });
  const nexts = (['keep', 'change', 'more', 'stop'] as const).map((n) => {
    const shut = n === 'keep' && said !== 'yes';
    return [
      n,
      t(n === 'more' ? 'bet_more' : DECISION[n]),
      t(shut ? 'bet_keep_only' : `bet_${n}_tip`),
      shut,
    ] as const;
  });
  const ready = !!lesson.trim() && (next !== 'more' || (to > today && to > d.review));
  return (
    <form
      className="bt-end"
      onSubmit={(e) => {
        e.preventDefault();
        // Once judged, this form is gone: what follows does not hang on it.
        void save.mutateAsync().then(
          () => {
            tell(t(next === 'more' ? 'bet_goes_on' : next === 'keep' ? 'bet_kept' : 'bet_noted'));
            onClose?.();
            if (next === 'change')
              void go({
                to: '/c/$company/objectives/bets/new',
                params: { company },
                search: { after: b.id },
              });
          },
          () => undefined,
        );
      }}
    >
      <h2>{t('bet_verdict')}</h2>
      {broken && (
        <p className="note bt-w">
          <Icon name="alert" size={16} />
          {t(judged.met ? 'bet_held_but' : 'bet_and_limit', {
            text: goal!.definition.guard!.text,
          })}
        </p>
      )}
      <p className="tx">{t(judged.few ? 'bet_few' : 'bet_proposed_tip')}</p>
      <Choices
        name={t('bet_verdict')}
        value={said}
        onChange={(v) => {
          setVerdict(v);
          setNext(null);
        }}
        of={verdicts}
      />
      <h3>{t('bet_what_next')}</h3>
      <Choices name={t('bet_what_next')} value={next} onChange={setNext} of={nexts} />
      {next === 'more' && (
        <Field label={t('bet_new_day')}>
          <input
            className="inp bt-day"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      )}
      <Field
        label={t(next === 'more' ? 'goal_why' : 'bet_lesson')}
        help={next === 'more' ? undefined : t('bet_lesson_tip')}
      >
        <textarea
          className="inp"
          rows={2}
          maxLength={500}
          placeholder={next === 'more' ? undefined : t('bet_lesson_ex')}
          value={lesson}
          onChange={(e) => setLesson(e.target.value)}
        />
      </Field>
      {next !== 'more' && pupils.length > 0 && (
        <fieldset className="bt-to">
          <legend>{t(next === 'keep' ? 'bet_who_works_so' : 'bet_who_knows')}</legend>
          {pupils.map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                checked={told.includes(a.id)}
                onChange={(e) =>
                  setTold(
                    e.target.checked ? [...told, a.id] : told.filter((other) => other !== a.id),
                  )
                }
              />
              <Face who={a} size={22} />
              {a.name}
            </label>
          ))}
        </fieldset>
      )}
      <FormError error={save.error} />
      <div className="row">
        <Button type="submit" kind="pri" disabled={!ready} busy={save.isPending}>
          {t(next === 'more' ? 'bet_go_on' : 'bet_end')}
        </Button>
        {onClose && <Button onClick={onClose}>{t('cancel')}</Button>}
      </div>
    </form>
  );
}
