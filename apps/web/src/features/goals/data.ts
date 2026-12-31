import type { GoalDefinition, Goals, Point, Shown, Word } from '@kete/goals';
import { type IconName, longDay, number } from '@kete/ui';
import { currentLocale, type Key, t } from '../../i18n/index.ts';
import { type Json, useDo, useRead } from '../../shared/api.ts';

export type GoalJ = Json<Shown> & { may: { change: boolean; write: boolean; say: boolean } };
export type StoryJ = Json<{ points: Point[]; words: Word[] }> & {
  /** What the agents did there since it began. */
  called: { used: number; tokens: number; counted: number } | null;
};
export type CountedJ = Json<Awaited<ReturnType<Goals['counted']>>>;
export type PartName = 'goal' | 'lever' | 'guard';
/** Followed at once in one place. The server holds to it. */
export const MOST = 3;

export const useGoals = () => useRead<{ today: string; goals: GoalJ[] }>(['goals'], '/goals');
export const useGoalStory = (id: string) => useRead<StoryJ>(['goals', id], `/goals/${id}`);
export const useCounted = (id: string, part: PartName, wanted: boolean) =>
  useRead<CountedJ>(['goals', id, part], `/goals/${id}/counted/${part}`, wanted);
export const useGoalDo = <I, O = unknown>(
  job: (path: string, input: I) => Promise<O>,
  quiet = true,
) => useDo<I, O>(job, { then: ['goals', 'work'], quiet });

/** A sign stands by the number; a word is said once, after. */
const isSign = (unit: string) => /^[^\p{L}\d]{1,2}$/u.test(unit);
const short = (n: number) => number(Math.abs(n) >= 1000 ? Math.round(n) : Math.round(n * 10) / 10);
export const figure = (n: number | null, unit: string) =>
  n === null
    ? '…'
    : `${short(n)}${isSign(unit) ? `${currentLocale() === 'fr' ? '\u00a0' : ''}${unit}` : ''}`;
/** The same, with what it counts. */
export const whole = (n: number | null, unit: string) =>
  `${figure(n, unit)}${unit && !isSign(unit) ? ` ${unit}` : ''}`;
export const target = ({
  side,
  target: n,
  unit,
}: Pick<GoalDefinition, 'side' | 'target' | 'unit'>) =>
  t(side === 'most' ? 'goal_at_most' : 'goal_out_of', { n: whole(n, unit) });

type How = GoalJ['standing']['how'];
const STATES: Record<How, [Key, IconName, 'ok' | 'wait' | 'bad' | '']> = {
  paused: ['goal_paused', 'pause', ''],
  not_begun: ['goal_not_begun', 'clock', ''],
  broken: ['goal_broken', 'alert', 'wait'],
  reached: ['goal_reached', 'check', 'ok'],
  missed: ['goal_missed', 'flag', 'bad'],
  unknown: ['goal_unknown_yet', 'clock', ''],
  early: ['goal_early', 'clock', ''],
  good: ['goal_good', 'check', 'ok'],
  watch: ['goal_watch', 'eye', 'wait'],
  danger: ['goal_danger', 'alert', 'bad'],
};
export const stateOf = ({ standing: { how } }: GoalJ) => {
  const [word, icon, tone] = STATES[how];
  return { word: t(word), icon, tone };
};
/** Whether today can be set against where one should be. */
export const runs = ({ standing: { how } }: GoalJ) => how !== 'paused' && how !== 'not_begun';

/** Where this pace leads, in a few words. */
export function leadsTo(g: GoalJ): string {
  const { definition: d, standing } = g;
  switch (standing.how) {
    case 'paused':
      return '';
    case 'not_begun':
      return t('goal_begins', { day: longDay(d.start) });
    case 'reached':
      return t('goal_done');
    case 'missed':
      return t('goal_over', { day: longDay(d.by) });
    case 'unknown':
      return t('goal_no_figure');
    default: {
      const { end } = standing;
      // Its state already says that it is too early.
      if (end === null) return '';
      return t('goal_pace', { n: whole(Math.abs(end) >= 10 ? Math.round(end) : end, d.unit) });
    }
  }
}
export const kindOf = ({ kind }: Pick<GoalDefinition, 'kind'>) =>
  t(kind === 'bold' ? 'goal_bold' : 'goal_firm');

/** What asks for a look first: someone waits for an answer, or it goes badly. */
export interface Waiting {
  goal: GoalJ;
  why: 'said' | 'risk';
}
/** Someone waits for their answer. */
export const useSaid = () =>
  waiting(useGoals().data?.goals ?? []).filter((w) => w.why === 'said').length;
export const waiting = (goals: GoalJ[]): Waiting[] =>
  goals.flatMap((goal): Waiting[] => {
    if (goal.paused) return [];
    const { may, last, standing } = goal;
    if (may.change && (last?.how === 'if' || last?.how === 'no')) return [{ goal, why: 'said' }];
    return may.write && (standing.how === 'danger' || standing.how === 'broken')
      ? [{ goal, why: 'risk' }]
      : [];
  });
